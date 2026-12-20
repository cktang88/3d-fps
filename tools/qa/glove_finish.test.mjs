// Inspect material preparation on the actual skinning + UV layouts. Only the
// network image decoders are mocked by inputFixture.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { FP_IDS } from '../../src/game/weapons/FPRig.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

function program(m) {
  const sh = { ...T.ShaderLib.standard, uniforms: {} };
  m.onBeforeCompile(sh, {});
  return sh;
}

test('all FP gloves share filtered fabric, preserve grip and use the correct UV sets', async () => {
  const { g } = await inputFixture([...PRIMARY_LIST, ...SECONDARY_LIST]);
  const models = new GunModels({ maxAniso: 4 });
  const tiles = new Set(), keys = new Set();
  for (const id of FP_IDS) {
    const fp = g.viewmodel.models.fp[id], mesh = fp.root.getObjectByProperty('isSkinnedMesh', true);
    const m = mesh.material, geometry = mesh.geometry;
    const { skinIndex, skinWeight, uv, uv1 } = geometry.attributes;
    const before = [m.map, m.normalMap, m.roughnessMap, m.aoMap];
    const original = m.normalScale.clone();
    models._prepArms(fp.root, true);
    const version = m.version;
    models._prepArms(fp.root, true);
    assert.equal(m.version, version, id + ' prepared twice');
    assert.equal(mesh.geometry, geometry);
    assert.equal(m.metalness, 0);
    assert.equal(m.metalnessMap, null);
    assert.equal(m.transparent, false);
    assert.equal(m.map.colorSpace, T.SRGBColorSpace);
    assert.equal(m.normalMap.colorSpace, T.NoColorSpace);
    assert.ok(m.normalScale.equals(original), id + ' flipped the tangent frame');
    assert.equal(m.map.anisotropy, 4);
    assert.equal(m.normalMap.anisotropy, 4);
    assert.ok(uv && uv1 && m.aoMap.channel === 1 && m.roughnessMap.channel === 0);
    [m.map, m.normalMap, m.roughnessMap, m.aoMap].forEach((t, i) => assert.equal(t, before[i]));
    const sh = program(m);
    assert.doesNotMatch(sh.fragmentShader, /gunGrime/);
    assert.match(sh.fragmentShader, /mapN\.xy \+= normalScale/);
    assert.match(sh.fragmentShader, /aoMapIntensity \* mix\(.*contact\)/);
    assert.equal(sh.fragmentShader.match(/texture2D\( garmentThread/g)?.length, 1);
    keys.add(m.customProgramCacheKey());
    tiles.add(sh.uniforms.garmentThread.value);
    // Check the classification against authored joints actually used. A
    // reordered skeleton must not turn a leather finger into a cloth sleeve.
    const first = sh.uniforms.firstHand.value, used = new Set();
    for (let i = 0; i < skinIndex.count; i++) for (let j = 0; j < 4; j++) {
      if (skinWeight.getComponent(i, j)) used.add(skinIndex.getComponent(i, j));
    }
    for (const j of used) {
      const name = mesh.skeleton.bones[j].name;
      assert.equal(j >= first, /^(Hand|Bone)_[LR]/.test(name), id + ' ' + name);
    }
    fp.gun.traverse(o => { if (o.material) assert.ok(!o.material.userData?.gloveSurface); });
  }
  assert.equal(keys.size, 1, 'one garment shader signature across guns');
  assert.equal(tiles.size, 1);
  const [thread] = tiles;
  assert.equal(thread.image.data.byteLength, 128 * 128 * 4);
  assert.equal(thread.generateMipmaps, true);
  assert.equal(thread.minFilter, T.LinearMipmapLinearFilter);
  assert.equal(thread.wrapS, T.RepeatWrapping);
  assert.equal(thread.wrapT, T.RepeatWrapping);
});

test('legacy arm packs stay separate and a previous shader hook survives on an authored glove', () => {
  const models = new GunModels({ maxAniso: 1 });
  const fallback = new T.MeshStandardMaterial();
  models._prepArms(new T.Mesh(undefined, fallback), false);
  assert.ok(fallback.userData.gunLook);
  assert.ok(!program(fallback).uniforms.garmentThread);

  const material = new T.MeshStandardMaterial({ name: 'arms', map: new T.Texture(),
    normalMap: new T.Texture(), aoMap: new T.Texture(), roughnessMap: new T.Texture() });
  material.aoMap.channel = 1;
  const mesh = new T.SkinnedMesh(undefined, material);
  mesh.skeleton = { bones: [{ name: 'Forearm_L' }, { name: 'Hand_L' }] };
  material.onBeforeCompile = function (shader) { shader.uniforms.kept = { value: this.uuid }; };
  material.customProgramCacheKey = () => 'legacyHook';
  models._prepArms(mesh, true);
  const shader = program(material);
  assert.equal(shader.uniforms.kept.value, material.uuid);
  assert.ok(shader.uniforms.garmentThread);
  assert.equal(material.map.anisotropy, 1);
  assert.match(material.customProgramCacheKey(), /^legacyHook\|fp-glove/);
  assert.notEqual(fallback.customProgramCacheKey(), material.customProgramCacheKey());
});

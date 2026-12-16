import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { Materials } from '../../src/world/Materials.js';
import { detailMaterial } from '../../src/world/DetailLayer.js';

test('surface wear has a lossless wrapping 512px data tile', async () => {
  const data = await readFile(new URL('../../public/assets/textures/wear.webp', import.meta.url));
  assert.equal(data.toString('ascii', 8, 16), 'WEBPVP8L');
  const header = data.readUInt32LE(21);
  assert.equal(1 + (header & 16383), 512);
  assert.equal(1 + ((header >>> 14) & 16383), 512);
});

test('wear affects hard finishes only and missing artwork uses the base shader', () => {
  const mats = new Materials({});
  const wear = mats.wear = new THREE.Texture();
  mats.get = () => ({map: new THREE.Texture()});
  const build = kind => {
    const mat = detailMaterial({mats}, kind);
    const sh = {...THREE.ShaderLib.standard, uniforms:{}};
    mat.onBeforeCompile(sh);
    return {sh,key:mat.customProgramCacheKey()};
  };
  for (const kind of ['metal', 'paint']) {
    const {sh} = build(kind);
    assert.equal(sh.uniforms.uWear.value, wear);
    assert.match(sh.fragmentShader, /#define IRON_WEAR/);
    assert.match(sh.fragmentShader, /texture2D\(uWear,/);
  }
  for (const kind of ['stone', 'wood', 'glass', 'leaf']) {
    assert.equal(build(kind).sh.uniforms.uWear, undefined);
  }
  const {key} = build('metal');
  mats.wear = null;
  const fallback = build('metal');
  assert.notEqual(fallback.key, key);
  assert.doesNotMatch(fallback.sh.fragmentShader, /#define IRON_WEAR/);
});

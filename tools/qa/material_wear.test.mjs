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
    assert.match(sh.fragmentShader, /textureLod\(uWear,/);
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

test('authored normal scales preserve low amplitude, sign and independent axes',()=>{
  const mats=new Materials({});
  for (const [x,y] of [[.22,.22],[.1,-.26],[0,.075],[-.1,0],[3,-4]]) {
    const mat=new THREE.MeshStandardMaterial({
      normalMap:new THREE.Texture(), normalScale:new THREE.Vector2(x,y)
    });
    mats.applyUnify(mat,{});
    assert.equal(mat.normalScale.x,THREE.MathUtils.clamp(x,-2,2));
    assert.equal(mat.normalScale.y,THREE.MathUtils.clamp(y,-2,2));
  }
});

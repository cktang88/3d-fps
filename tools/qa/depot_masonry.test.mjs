import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { Materials } from '../../src/world/Materials.js';
import { depotMasonry } from '../../src/world/DepotMasonry.js';
import { contacts } from '../../src/render/ContactAtlas.js';
import { daylight } from '../../src/render/Daylight.js';

function compile(mat) {
  const shader={...ShaderLib.standard,uniforms:{}};
  mat.onBeforeCompile(shader);
  return {...shader,key:mat.customProgramCacheKey()};
}

test('the office reuses all three maps without readdressing brick on the rest of the level',()=>{
  const mats=new Materials({});
  const base=mats.mats.brick=new MeshStandardMaterial({
    map:new Texture(),normalMap:new Texture(),roughnessMap:new Texture(),color:0xc9bdb2,
  });
  mats.surfaceOf.set(base,'concrete');
  mats.applyUnify(base,{grime:.45,wet:.8});
  const original=compile(base);
  const wall=depotMasonry(mats);
  assert.notEqual(base,wall);
  assert.equal(mats.surface(wall),mats.surface(base));
  assert.ok(wall.color.equals(base.color));
  for(const key of ['map','normalMap','roughnessMap']){
    assert.equal(wall[key],base[key]);
    assert.deepEqual(base[key].repeat.toArray(),[1,1]);
  }
  assert.equal(compile(base).fragmentShader,original.fragmentShader);
  const bonded=compile(wall);
  assert.notEqual(bonded.key,original.key);
  assert.equal(compile(base).key,original.key);
  assert.doesNotMatch(original.fragmentShader,/depotCuts/);
  assert.match(bonded.fragmentShader,/depotCuts/);
  // Grading and weathering remain in the normal pipeline.
  assert.equal(bonded.uniforms.uUnifyMode,original.uniforms.uUnifyMode);
  assert.equal(bonded.uniforms.uWet,original.uniforms.uWet);
});

test('daylight and contact variants keep the same material address and have distinct program keys',()=>{
  const mats=new Materials({});
  mats.mats.brick=new MeshStandardMaterial({map:new Texture()});
  mats.applyUnify(mats.mats.brick,{});
  const wall=depotMasonry(mats);
  wall.userData.hasContacts=true;
  const grid=daylight.uDayGrid.value, atlas=contacts.uContactMap.value;
  const keys=new Set();
  try {
    for(const sun of [false,true])for(const contact of [false,true]){
      daylight.uDayGrid.value=sun?new Texture():null;
      contacts.uContactMap.value=contact?new Texture():null;
      const s=compile(wall);
      keys.add(s.key);
      assert.equal(!!s.uniforms.uDayGrid,sun);
      assert.equal(!!s.uniforms.uContactMap,contact);
      assert.match(s.fragmentShader,/depotCuts/);
      assert.match(s.vertexShader,/vMapUv = wallUV/);
    }
    assert.equal(keys.size,4);
  } finally {
    daylight.uDayGrid.value=grid;
    contacts.uContactMap.value=atlas;
  }
});

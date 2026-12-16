import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Materials } from '../../src/world/Materials.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { spinAircon } from '../../src/world/Aircon.js';
import { windMaterial } from '../../src/world/maps/GardenWind.js';
import { town } from '../../src/world/maps/SaffronDetail.js';

test('wind and fan shaders retain the shared lighting pass, clock and separate program keys', () => {
  const mats = new Materials({}), wind = new THREE.Vector3(2.2, 0, .9);
  const keys = new Set();
  for (const name of ['cloth', 'foliage', 'exterior_aircon_unit_01', 'exterior_aircon_unit_02']) {
    const material = new THREE.MeshStandardMaterial({name});
    if (name === 'cloth') mats.applyUnify(material);
    const plant = name === 'cloth' || name === 'foliage';
    if (plant) windMaterial({game:{ambience:{wind}}}, material, name, 'bend.x = breezeTime;');
    mats.applyUnify(material);
    if (!plant) spinAircon(material);
    const shader = {...THREE.ShaderLib.standard, uniforms:{}};
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /vUWP =/);
    if (plant) {
      assert.equal(shader.uniforms.breezeWind.value, wind);
      assert.equal(shader.uniforms.breezeTime, Materials.unify.uTime);
      assert.match(shader.vertexShader, /transformed \+= bend/);
    } else if (name.endsWith('_01')) {
      assert.equal(shader.uniforms.fanTime, Materials.unify.uTime);
      assert.match(shader.vertexShader, /transformed.xy \+= travel/);
    } else assert.equal(shader.uniforms.fanTime, undefined, 'grille should stay fixed');
    keys.add(material.customProgramCacheKey());
  }
  assert.equal(keys.size, 4);
});

test('Saffron pennants keep both corners pinned and replay the same wind without drift', () => {
  const motions = [];
  town(new DetailLayer({addMotion(root, update) { motions.push({root, update}); }}), 7.08);
  const {root, update} = motions.find(m => m.root.name === 'market-pennants');
  const p = root.geometry.attributes.position, wind = new THREE.Vector3(2.2,0,.9);
  update(.4,wind);
  const first = p.array.slice();
  update(1.05,wind);
  const point = new THREE.Vector3(), old = new THREE.Vector3();
  for (let i=0; i<p.count; i++) {
    point.fromBufferAttribute(p,i);
    assert(root.geometry.boundingSphere.containsPoint(point));
    const distance = point.distanceTo(old.fromArray(first,3*i));
    if (i%4 < 2) assert.equal(distance,0);
    else assert(distance > 0 && distance < .5);
  }
  update(.4,wind);
  assert.deepEqual(p.array,first);
});

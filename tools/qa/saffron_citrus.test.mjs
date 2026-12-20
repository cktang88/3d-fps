import assert from 'node:assert/strict';
import test from 'node:test';
import { ShaderLib, Vector3 } from 'three';
import { Materials } from '../../src/world/Materials.js';
import { produce } from '../../src/world/maps/SaffronDetail.js';
import { citrus } from '../../src/world/maps/SaffronMarket.js';

test('citrus normals and peel coordinates agree at both poles and along the seam', () => {
  for (const variety of [-1, 0, 1]) for (let slot = 0; slot < 34; slot++) {
    let fruit;
    produce({ mesh(_, geometry) { fruit = geometry; } }, { add() {} }, null, 0, 0, 0, variety, slot);
    const { position, normal, uv } = fruit.attributes;
    const { widthSegments: cols, heightSegments: rows } = fruit.parameters;
    const n = new Vector3(), p = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const first = row * (cols + 1);
      for (let i = first; i <= first + cols; i++) {
        n.fromBufferAttribute(normal, i);
        p.fromBufferAttribute(position, i);
        assert(Math.abs(n.length() - 1) < 1e-6 && n.dot(p) > 0);
        if (row > 0 && row < rows && i !== first + cols) continue;
        assert(n.distanceTo(new Vector3().fromBufferAttribute(normal, first)) < 1e-6);
        assert.equal(uv.getX(i), uv.getX(first));
        assert.equal(uv.getY(i), uv.getY(first));
      }
    }
  }
});

test('citrus trays show both ends of the fruit and leaves stay at a stem', () => {
  for (const variety of [-1, 0, 1]) {
    const stems = new Set(), columns = [new Set(),new Set(),new Set()];
    for (let slot=0; slot<24; slot++) for (const leaf of [false,true]) {
      let uv;
      produce({ mesh(_, g) { uv = g.attributes.uv; } }, { add() {} }, null,
        0, 0, 0, variety, slot, { leaf });
      const end = (uv.getY(0)*3-variety-1)*128;
      if (leaf) assert(end>118);
      else {
        stems.add(end>116);
        columns[slot%3].add(Math.floor(uv.getX(0)*3));
      }
    }
    assert.equal(stems.size,2);
    assert(columns.every(c=>c.size>1));
  }
});

test('rind gloss uses the existing peel sample and avoids the prop projection boundary', () => {
  const rind = citrus({ mats: new Materials({}) });
  const shader = { ...ShaderLib.standard, uniforms: {} };
  rind.onBeforeCompile(shader);
  const { grime, wet, streaks, contact } = rind.userData.unify;
  assert.deepEqual([grime, wet, streaks, contact], [0, 0, 0, 0]);
  assert.match(shader.fragmentShader, /sampledDiffuseColor\.a/);
  const override = shader.fragmentShader.indexOf('roughnessFactor = clamp(roughness +');
  assert(override > shader.fragmentShader.indexOf('float uIndoorK'));
  assert(override < shader.fragmentShader.indexOf('#include <lights_physical_fragment>'));
  assert.equal(rind.roughnessMap, null);
  const relief = shader.fragmentShader.slice(override,shader.fragmentShader.indexOf('#include <lights_physical_fragment>'));
  assert.match(relief,/dFdx\(rindGrain\)/);
  assert.match(relief,/dFdy\(rindGrain\)/);
  assert.doesNotMatch(relief,/uWet|texture(?:2D)?\(/);
  assert.equal(rind.normalMap,null);
  assert.equal(rind.bumpMap,null);
  const alpha = rind.map.image.data.filter((_, i) => i % 4 === 3);
  assert(alpha.some(a => a < 100) && alpha.some(a => a > 190));
});

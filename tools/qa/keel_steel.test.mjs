import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';

// The overlap audit sees exposed coplanar triangles. These probes also
// check the depth of the underlying seats in the merged game meshes.
test('Keel shed and hull joints', async t => {
  const game = await loadMap('keel');
  t.after(() => game.physics.world.free());
  const { group } = game.level;
  group.updateWorldMatrix(true, true);
  const sides = [-1, 1];
  function hits(names, point, direction) {
    const parts = group.children.filter(m => names.includes(m.material?.name));
    const ray = new Raycaster(new Vector3(...point), new Vector3(...direction), 0, .4);
    return ray.intersectObjects(parts, false);
  }
  function seat(outer, inner, point, direction, minMM, maxMM) {
    const [a, b] = hits([outer, inner], point, direction);
    assert.equal(a?.object.material.name, outer, 'Outer face at ' + point);
    assert.equal(b?.object.material.name, inner, 'Backing at ' + point);
    const step = 1000 * (b.distance - a.distance);
    assert(step > minMM && step < maxMM, 'Depth at ' + point + ' measured ' + step + ' mm');
  }

  await t.test('flashing covers the full depth of the shed infill', () => {
    for (const s of sides) for (const z of [-2.28, -.18, 1.22, 4.07]) {
      for (const x of [36.214, 36.25, 36.302]) {
        seat('whiteMetal', 'polar', [x*s, 4.89, z], [0, 1, 0], 90, 113);
      }
    }
  });

  await t.test('only one gutter and one plinth face cover each return', () => {
    for (const s of sides) for (const end of sides) {
      const gutter = hits(['metalDark'], [36.21*s, 8.21, .003*end], [0, 1, 0]);
      assert.equal(gutter.length, 1);
      assert(Math.abs(gutter[0].point.y - 8.3125) < .001);
      for (const z of [23.651, 23.712]) {
        const trim = hits(['metalDark'], [32.161*s, .71, z*end], [0, -1, 0]);
        assert.equal(trim.length, 1);
        assert(Math.abs(trim[0].point.y - .568) < .001);
      }
    }
  });

  await t.test('bands wrap over both edges of all sixteen rib feet', () => {
    for (const s of sides) for (const z of sides) for (const span of [3.6, 8.4, 13.2, 18]) {
      for (const y of [1, 3.55]) for (const end of sides) {
        seat('metalDark', 'detail-paint', [s*span + end*.456, y, z*7.75], [0, 0, z], 10, 19);
      }
    }
  });

  await t.test('the gantry catch sits inside the post and the flange projects beyond the web', () => {
    for (const s of sides) {
      for (const span of [3.6, 18]) {
        seat('detail-paint', 'detail-paint', [s*(span+.8), 11.863, -10.897*s], [-s, 0, 0], 6, 17);
      }
      for (const y of [10.277, 10.784]) {
        seat('oxide', 'oxide', [3.2*s, y, 10.88*s], [s, 0, 0], 15, 26);
      }
    }
  });
});

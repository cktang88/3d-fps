import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Raycaster, Vector3 } from 'three';
import { leafFrame, locks } from '../../src/world/DepotContainer.js';

const sides = [-1, 1];
const sight = new Vector3(0, 0, -1);

for (const open of [false, true]) test(`${open ? 'Open' : 'Closed'} freight doors have seated heads with broad crowns`, () => {
  for (const side of sides) {
    // Bring each leaf to the same local frame. Dimensions below are mm.
    const parts = [];
    locks({ add(g) { parts.push(new Mesh(g)); } }, { world:leafFrame(side, open).invert(), open });
    const heads = new Set();
    const hits = (x, y) => new Raycaster(new Vector3(x, y, 92).multiplyScalar(.001), sight)
      .intersectObjects(parts, false);
    function inspect(x, y, face) {
      const front = hits(x, y)[0];
      assert.ok(front, `Missing head at ${x}, ${y}`);
      const head = front.object;
      heads.add(head);
      const p = head.geometry.attributes.position;
      const height = front.point.z * 1000 - face;
      assert.ok(height > 3.5 && height < 4.3);
      assert.ok((head.geometry.index?.count ?? p.count) <= 16*3);
      // The centre and a 6 mm circle lie on one face. A pointed or
      // pyramidal tip would shade the plate and fail this depth check.
      for (const [dx, dy] of [[3,0], [0,3], [-3,0], [0,-3]]) {
        const h = hits(x+dx, y+dy)[0];
        assert.ok(h?.object === head, 'Crown too narrow');
        assert.ok(Math.abs(h.point.z - front.point.z) < .00005);
      }
      let seated = 0;
      for (let i=0; i<p.count; i++) {
        const u = 1000*p.getX(i), v = 1000*p.getY(i), z = 1000*p.getZ(i);
        if (z >= face) continue;
        const radius = Math.hypot(u-x, v-y);
        assert.ok(radius > 7.5 && radius < 9.5);
        const support = hits(u, v).find(hit => hit.object !== head);
        assert.ok(support);
        const engagement = 1000*support.point.z - z;
        assert.ok(engagement > .1 && engagement < .5, `Unseated edge at ${u}, ${v}`);
        seated++;
      }
      assert.ok(seated >= 6);
    }
    for (const lane of sides) {
      const rod = side*200 + lane*225;
      for (const s of sides) {
        for (const y of [151,239,1105,2053,2141]) inspect(rod+34*s, y, 16);
        inspect(rod-190*side, 344+47*s, 16);
      }
      inspect(rod-25*side, 344, 53);
    }
    assert.equal(heads.size, 26);
  }
});

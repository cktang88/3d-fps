import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Raycaster, Vector3 } from 'three';
import { Level } from '../../src/world/Level.js';
import { depotStorage } from '../../src/world/DepotStorage.js';

test('Depot storage roofs meet their shells around the whole eave and slope up to the inlet', () => {
  const level = Object.assign(Object.create(Level.prototype), {
    mats:{get:key=>key}, batches:new Map(), navGeos:[], minimapShapes:[],
  });
  depotStorage(level);
  assert.equal(level.navGeos.length,0);
  assert.equal(level.minimapShapes.length,0);
  const shapes = [...level.batches.values()].flatMap(b=>b.geos.map(({g})=>g));
  const meshes = shapes.map(g=>new Mesh(g));
  const ray = new Raycaster();
  for (const [x,z,r,eave,peak] of [
    [95,-20,3.6,22,23.88],[101,-12,3.6,22,23.88],[95,-4,3.6,22,23.88],
    [55,95,5.5,26.25,27.5],
  ]) {
    // Cast in from just outside one vessel so the other bins cannot hide a gap.
    const target = new Vector3(), dir = new Vector3();
    for(let i=0;i<48;i++) {
      const angle=(i+.31)*Math.PI/24;
      dir.set(Math.cos(angle),0,Math.sin(angle));
      function radius(y) {
        ray.ray.origin.set(x,y,z).addScaledVector(dir,r+1);
        ray.ray.direction.copy(dir).negate();
        ray.far=r+1;
        const [hit]=ray.intersectObjects(meshes,false);
        assert(hit,'Open sky through vessel at '+[x,y,z]);
        return hit.point.distanceTo(target.set(x,y,z));
      }
      const wall=radius(eave-.006), edge=radius(eave+.006);
      assert(wall>.98*r && wall<=r+.001);
      assert(Math.abs(edge-wall)<.03,'Mismatched rim at '+[x,z]);
      for(const f of [.25,.5,.75]) {
        const actual=radius(eave+(peak-eave)*f);
        assert(Math.abs(actual-(r*(1-f)+.4*f))<.08,'Inverted roof at '+[x,z]);
      }
    }
  }
});

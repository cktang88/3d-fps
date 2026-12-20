import assert from 'node:assert/strict';
import test from 'node:test';
import { DoubleSide, Raycaster, Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';
import { brokenIce } from '../../src/world/maps/KeelIce.js';
import { iceCuts } from '../../src/world/maps/KeelLanes.js';

test('each end of the ice passage has a closed, unfolded bank over its clearance fill', t => {
  const a=new Vector3(), b=a.clone(), c=a.clone(), up=new Vector3(0,1,0);
  const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const ray=new Raycaster();
  let count=0, worst=0, clearance=Infinity;
  for (const cut of iceCuts.flat()) {
    const [x,z,,,,yaw=0]=cut, colliders=[], navGeos=[];
    const level={navGeos, box(){}, mats:{surface:()=> 'ground'},
      game:{physics:{addTrimesh:m=>colliders.push(m)}}, mesh(m,g){this.visible=g;}};
    brokenIce(level,{},...cut);
    const [outer,core]=colliders, g=outer.geometry, pos=g.attributes.position;
    assert.equal(g,navGeos[0]);
    assert.equal(g,level.visible);
    outer.material.side=DoubleSide;
    const normals=new Map();
    for(let i=0; i<pos.count; i++) {
      const key=a.fromBufferAttribute(pos,i).toArray().join();
      const n=b.fromBufferAttribute(g.attributes.normal,i);
      if (normals.has(key)) assert(n.distanceTo(normals.get(key))<1e-6,'Split rim at '+key);
      else normals.set(key,n.clone());
    }
    let low=Infinity, high=-Infinity;
    for(const {start,count:n,materialIndex:k} of g.groups) {
      const axis=new Vector3(...axes[k]).applyAxisAngle(up,yaw);
      for(let j=start; j<start+n; j+=3) {
        a.fromBufferAttribute(pos,g.index.getX(j));
        b.fromBufferAttribute(pos,g.index.getX(j+1));
        c.fromBufferAttribute(pos,g.index.getX(j+2));
        if(k===2) {
          low=Math.min(low,a.y,b.y,c.y);
          high=Math.max(high,a.y,b.y,c.y);
        }
        b.sub(a);
        c.sub(a);
        const sum=b.lengthSq()+c.lengthSq()+b.distanceToSquared(c);
        a.crossVectors(b,c);
        assert(a.dot(axis)>0,'Fold at bank '+x+' face '+k);
        worst=Math.max(worst,sum/(Math.sqrt(12)*a.length()));
        count++;
      }
    }
    assert(high-low>1,'Flat crest at '+x);
    const points=core.geometry.attributes.position;
    a.fromBufferAttribute(points,0);
    for(let i=1; i<points.count; i++) {
      b.fromBufferAttribute(points,i).sub(a);
      const distance=b.length();
      ray.set(a,b.normalize());
      const hits=ray.intersectObject(outer);
      assert.equal(hits.length,1,'Opening or fold in bank '+x);
      clearance=Math.min(clearance,hits[0].distance-distance);
    }
  }
  assert(clearance>.005 && worst<16);
  t.diagnostic(count+' triangles, worst inverse mean ratio '+worst.toFixed(2)+', minimum inset '+clearance.toFixed(3)+' m');
});

test('Keel bank geometry and shading', async t => {
  const game = await loadMap('keel');
  t.after(() => game.physics.world.free());
  game.level.group.updateWorldMatrix(true, true);
  const mesh = game.level.group.getObjectByName('detail-stone');
  await t.test('the cut covers the core at both condenser aisles', () => {
    const bank = game.level.group.children.filter(m => m === mesh || m.name.startsWith('lvl_glacier@'));
    const ray = new Raycaster();
    ray.far = .4;
    for (const side of [-1, 1]) for (const y of [5.76, 5.94, 6.42, 7.33, 7.86, 7.89]) {
      for (const z of [-28.3, -29, -30.65, -30.9, -31.4, -31.8]) {
        ray.set(new Vector3(side * 3.56, y, z), new Vector3(-side, 0, 0));
        const [hit] = ray.intersectObjects(bank, false);
        assert(hit?.object === mesh && Math.abs(hit.point.x) > 3.204,
          'Exposed ice core at ' + ray.ray.origin.toArray());
      }
    }
  });
  const { attributes, index } = mesh.geometry;
  const { position, normal, color } = attributes;
  const points = new Map(), byIndex = [];
  let seams = 0;
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i);
    if (p.y < 7.5 || Math.abs(p.z) < 31.5) continue;
    const key = p.toArray().join();
    const n = new Vector3().fromBufferAttribute(normal, i);
    const tint = new Vector3().fromBufferAttribute(color, i);
    assert(tint.x > 0 && tint.x <= 1, 'Invalid cavity value at ' + key);
    const v = points.get(key);
    if (v) {
      seams++;
      assert(v.n.distanceTo(n) < 1e-5, 'Split normal at ' + key);
      assert(v.tint.distanceTo(tint) < 1e-5, 'Split shading at ' + key);
    } else {
      points.set(key, { p, n, tint, neighbors: new Set() });
    }
    byIndex[i] = points.get(key);
  }
  assert(seams > 0, 'Expected shared vertices along the cliff strips');

  // Measure local concavity on the final triangles, independently of the
  // construction grid and the longer range samples used by the finish.
  const count = mesh.userData.mainCount ?? index.count;
  const ab = new Vector3(), ac = new Vector3();
  let worst = 0, samples = 0;
  for (let i = 0; i < count; i += 3) {
    const a = byIndex[index.getX(i)], b = byIndex[index.getX(i + 1)], c = byIndex[index.getX(i + 2)];
    if (!a || !b || !c) continue;
    a.neighbors.add(b).add(c);
    b.neighbors.add(a).add(c);
    c.neighbors.add(a).add(b);
    // The former vertical seams ran from mismatched heights on the
    // upper bed to the crest. Exclude the overhanging rear return.
    if (Math.min(a.p.y, b.p.y, c.p.y) < 10.4 ||
        Math.max(Math.abs(a.p.z), Math.abs(b.p.z), Math.abs(c.p.z)) >= 33.56) continue;
    ab.subVectors(b.p, a.p);
    ac.subVectors(c.p, a.p);
    const sum = ab.lengthSq() + ac.lengthSq() + b.p.distanceToSquared(c.p);
    const twiceArea = ab.cross(ac).length();
    // Inverse mean ratio ranges from one at equilateral to infinity
    // as the triangle collapses, independent of the mesh resolution.
    worst = Math.max(worst, sum / (Math.sqrt(12) * twiceArea));
    samples++;
  }
  assert(samples > 1000 && worst < 16, 'Needle triangles on upper rock');
  t.diagnostic(`${samples} upper triangles, worst inverse mean ratio ${worst.toFixed(2)}`);
  const median = xs => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const edge = new Vector3();
  for (const side of [-1, 1]) {
    const open = [], inset = [];
    for (const { p, n, tint, neighbors } of points.values()) {
      if (p.y < 9.4 || Math.sign(p.z) !== side || neighbors.size < 5) continue;
      let sum = 0;
      for (const q of neighbors) {
        const elevation = edge.subVectors(q.p, p).normalize().dot(n);
        sum += Math.max(0, elevation) ** 2;
      }
      const concavity = sum / neighbors.size;
      if (concavity < .003) open.push(tint.x);
      if (concavity > .11) inset.push(tint.x);
    }
    assert(open.length > 100 && inset.length > 20, 'Insufficient bank samples');
    const shelf = median(open), crease = median(inset);
    t.diagnostic(`z sign ${side}, ${open.length} shelves ${shelf.toFixed(3)}, ${inset.length} recesses ${crease.toFixed(3)}`);
    assert(shelf > .68, 'Exposed rock should retain skylight');
    assert(crease < .5 && shelf - crease > .25, 'Recesses need local relief');
  }
});

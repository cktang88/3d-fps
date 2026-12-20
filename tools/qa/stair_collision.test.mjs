import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { G, Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { FallContacts } from '../../src/game/bots/FallContacts.js';
import { buildOccField, clearOccField, occFieldAt } from '../../src/render/OccField.js';
import { Level } from '../../src/world/Level.js';

const v=(x,y,z)=>new Vector3(x,y,z);
const down=v(0,-1,0);

async function flight(t,convex) {
  const physics=await Physics.create();
  t.after(()=>physics.world.free());
  const level=new Level({physics},{get:id=>id,surface:()=> 'metal'});
  level.stairs('steel',-14.8,-10,Math.PI/2,3.4,1.8,2.8,1.8,{steps:10,convex});
  physics.step(1/60);
  return {level,physics};
}

test('Only closed flights opt into solid hulls, preserving the ramp used for navigation',async t=>{
  const old=await flight(t,false), solid=await flight(t,true);
  assert.throws(()=>solid.level.stairs('steel',0,0,0,2,2,4,0,{open:true,convex:true}),/closed flight/);
  assert.deepEqual(solid.level.footSurfaces,old.level.footSurfaces);
  assert.deepEqual(solid.level.navGeos[0].attributes.position.array,old.level.navGeos[0].attributes.position.array);
  const slope=v(-1.8,2.8,0).normalize();
  for(const {physics} of [old,solid]) {
    const type=physics===old.physics?'TriMesh':'ConvexPolyhedron';
    const probe=(p,n,d,normal)=>{
      const hit=physics.raycast(p,n,d+.2,G.WORLD,undefined,true);
      assert(hit && Math.abs(hit.distance-d)<.0001 && hit.normal.distanceTo(normal)<.001,'Surface at '+p.toArray());
      assert.equal(hit.data.surface,'metal');
      assert.equal(hit.collider.shapeType(),physics.R.ShapeType[type]);
    };
    for(const z of [-10.95,-10,-9.05]) {
      probe(v(-13.4,4,z),down,1.3,slope);
      probe(v(-13.4,1,z),v(0,1,0),.78,down);
      probe(v(-11,2.3,z),v(-1,0,0),1,v(1,0,0));
    }
    probe(v(-13.4,2.2,-13),v(0,0,1),1.3,v(0,0,-1));
    assert(!physics.raycast(v(-13.4,2.9,-13),v(0,0,1),6,G.WORLD,undefined,true));
  }
});

test('A round can penetrate the toe but cannot emerge inside a deep solid return',async t=>{
  const {physics}=await flight(t,true);
  const impacts=[];
  const sim=new Ballistics({
    physics,player:{},actors:[],bots:[],mode:{},
    onBulletImpact(p,n,surface,dir,b,exit=false){impacts.push({y:p.y,surface,exit});},
  });
  function shoot(x) {
    impacts.length=0;
    return sim.fire(null,v(x,4,-10),down,{velocity:880,penetration:2.5});
  }
  const through=shoot(-14.74);
  assert(!through.dead);
  assert.deepEqual(impacts.map(h=>h.exit),[false,true]);
  assert(impacts.every(h=>h.surface==='metal'));
  assert(Math.abs(impacts[0].y-(1.8+.06*1.8/2.8))<.0001 && Math.abs(impacts[1].y-1.78)<.0001);
  assert(Math.abs(through.pen-(2.5-30*(impacts[0].y-impacts[1].y)))<.001);
  // Exercise both sides of the 600 mm reverse probe used to find an exit.
  for(const x of [-14.3,-13.4]) {
    assert(shoot(x).dead);
    assert.equal(impacts.length,1);
    assert.equal(impacts[0].surface,'metal');
    assert(!impacts[0].exit);
  }
});

test('Fallen bodies and reflection occlusion see the same faces on a closed hull',async t=>{
  t.after(clearOccField);
  const normal=v(-1.8,2.8,0).normalize();
  let field;
  for(const convex of [false,true]) {
    const {physics}=await flight(t,convex);
    const p=v(-13.4,2.7,-10);
    const contacts=new FallContacts(physics,p);
    for(const h of [-.02,.03]) {
      const q=p.clone().addScaledVector(normal,h);
      assert(contacts.resolve(q,.1));
      assert(q.distanceTo(p.clone().addScaledVector(normal,.1))<.00001);
    }
    const info=buildOccField(physics,{cell:.1});
    assert.equal(info.tris,12);
    const rows=[-14.65,-13.4,-12.7].map(x=>occFieldAt(x,-10));
    if(field) assert.deepEqual(rows,field);
    field=rows;
  }
});

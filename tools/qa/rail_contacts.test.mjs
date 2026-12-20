import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Mesh, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, Physics } from '../../src/core/Physics.js';
import { FallContacts } from '../../src/game/bots/FallContacts.js';
import { bentStock } from '../../src/world/BentStock.js';
import { railContacts } from '../../src/world/RailContacts.js';
import { solidParts } from '../../src/world/maps/OrchardCollision.js';

const v=(x,y,z)=>new Vector3(x,y,z);
const r=.0212, hand=1.05, body=.1;
async function scene(t) {
  const ph=await Physics.create();
  t.after(()=>ph.world.free());
  return ph;
}
function guard() {
  return [
    bentStock([[-1,0,0],[-1,hand,0],[1,hand,0],[1,0,0]],r,{bend:.09}),
    new CylinderGeometry(.01685,.01685,2,12).rotateZ(Math.PI/2).translate(0,.51,0),
  ];
}
function expectContact(snapshot,p,expected,support=false) {
  assert.equal(snapshot.resolve(p,body),support);
  assert(p.distanceTo(expected)<.00002,'Particle at '+p.toArray()+' expected '+expected.toArray());
}

test('Merged guard resolves one contact on the actual grip, including a swept return and a knee rail',async t=>{
  const ph=await scene(t), parts=guard();
  const collider=ph.addTrimesh(new Mesh(mergeGeometries(parts)),{surface:'metal',fallRails:railContacts(parts)});
  ph.step(1/60);
  const s=new FallContacts(ph,v(0,0,0));
  expectContact(s,v(0,hand+.05,0),v(0,hand+r+body,0),true);
  expectContact(s,v(-.95,.76,0),v(-1+r+body,.76,0));
  expectContact(s,v(0,.51,.05),v(0,.51,.01685+body));
  expectContact(s,v(0,.76,0),v(0,.76,0));
  const arc=d=>v(-.91,hand-.09,0).addScaledVector(v(-1,1,0).normalize(),.09+d);
  expectContact(s,arc(.05),arc(r+body),true);
  // The straight and both returns remain part of the original shot mesh.
  const hit=y=>ph.raycast(v(.3,y,1),v(0,0,-1),2,G.WORLD,undefined,true);
  assert.equal(hit(.76),null);
  assert.equal(hit(hand).collider,collider);
  assert.equal(hit(.51).data.surface,'metal');
  assert(Math.abs(hit(hand).distance-(1-r))<.001);
});

test('A body clip still prevents a fall through the gap and a shot still crosses it',async t=>{
  const ph=await scene(t), parts=guard();
  ph.addStaticBox(v(0,.53,0),v(1,.53,r),null,{surface:'metal',clip:true});
  ph.addTrimesh(new Mesh(mergeGeometries(parts)),{surface:'metal',fallRails:railContacts(parts)});
  ph.step(1/60);
  const s=new FallContacts(ph,v(0,0,0));
  assert(s.solids.some(({bounds})=>bounds.containsPoint(v(0,.76,0))),'Finite bounds for the clip box');
  expectContact(s,v(0,.76,.05),v(0,.76,body+r));
  const eye=v(0,.76,1),direction=v(0,0,-1);
  assert(ph.raycast(eye,direction,2)?.data.clip);
  assert.equal(ph.raycast(eye,direction,2,G.WORLD,undefined,true),null);
});

test('Curved pipe and square pickets use their final pose, with no distant fall work',async t=>{
  const ph=await scene(t);
  const spindles=Array.from({length:40},(_,i)=>
    new BoxGeometry(.014,1,.014).rotateY(Math.PI/5).translate(i,.5,0));
  const path=new CatmullRomCurve3([v(0,0,0),v(1,0,0),v(1,-.18,0)]);
  const pipe=new TubeGeometry(path,12,r,10).translate(0,1.5,.48);
  solidParts({game:{physics:ph}},'metal',[...spindles,pipe],{rail:true});
  ph.step(1/60);
  const near=new FallContacts(ph,v(0,.7,0));
  const far=new FallContacts(ph,v(0,0,27));
  assert(near.rails.length>0 && near.rails.flatMap(group=>group.rails).length<20);
  assert.equal(far.rails.length,0);
  expectContact(near,v(0,.6,.03),v(0,.6,.107));
  expectContact(near,v(0,.6,0),v(.107,.6,0));
  const middle=path.getPointAt(.5).add(v(0,1.5,.48));
  expectContact(near,middle.clone().add(v(0,0,.05)),middle.add(v(0,0,r+body)));
  assert.throws(()=>railContacts([new BoxGeometry(.4,1,.4)]),/spindle/);
});

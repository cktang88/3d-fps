// node --test tools/qa/thrown_props.test.mjs
import {strict as assert} from 'node:assert';
import test from 'node:test';
import {Scene,Texture,Vector3} from 'three';
import {FlightProp, thrownModel} from '../../src/render/ThrownProps.js';
import {SmokeClouds} from '../../src/game/Smoke.js';

test('lathed seams and bent metal retain area and surface normals',()=>{
  const a=new Vector3(),b=new Vector3(),c=new Vector3();
  for(const {geometry:g} of [thrownModel(),thrownModel(false,true),thrownModel(true)]) {
    const {position:p,normal:n}=g.attributes, ix=g.index.array;
    assert.ok(ix.length<4200);
    for(let i=0;i<ix.length;i+=3) {
      a.fromBufferAttribute(p,ix[i]);
      b.fromBufferAttribute(p,ix[i+1]);
      c.fromBufferAttribute(p,ix[i+2]);
      assert.ok(b.sub(a).cross(c.sub(a)).length()>1e-10);
      assert.ok(a.fromBufferAttribute(n,ix[i]).lengthSq()>.95);
    }
  }
});

test('a grounded smoke shell stays at the source until its cloud expires or the round ends',()=>{
  const scene=new Scene(),normal=new Vector3(0,1,0),v=new Vector3();
  const cloud=new SmokeClouds({renderer:{scene},effects:{smokeTex:new Texture()}});
  const shell=new FlightProp(true,v);
  shell.position.set(0,.06,0);
  cloud.add(shell.position,shell);
  assert.equal(shell.parent,null,'No frozen can in flight');
  cloud.clear();
  shell.tumble(1/60,v,{point:new Vector3(),normal});
  assert.equal(shell.settled,true);
  for(const end of ['discard','expire']) {
    cloud.add(shell.position,shell);
    cloud.update(7);
    assert.equal(shell.parent,scene);
    assert.ok(cloud.clouds[0].center.y>1);
    assert.ok(Math.abs(clearance(shell,normal))<.001);
    if (end==='expire') cloud.update(4);
    else cloud.clear();
    assert.equal(scene.children.length,0);
  }
});

function clearance(prop,n) {
  const {body}=prop, p=body.geometry.getAttribute('position');
  const v=new Vector3();
  let min=Infinity;
  for(let i=0;i<p.count;i++)min=Math.min(min,v.fromBufferAttribute(p,i)
    .applyQuaternion(body.quaternion).add(body.position).add(prop.position).dot(n));
  return min;
}

test('the casting in the glove keeps its size on release and reuses a single draw',()=>{
  const held=thrownModel(false,true), loose=thrownModel();
  const p=loose.geometry.attributes.position, h=held.geometry.attributes.position;
  assert.ok(p.count<h.count);
  assert.deepEqual(h.array.slice(0,p.array.length),p.array);
  for(const smoke of [true,false]) {
    const m=thrownModel(smoke), next=thrownModel(smoke);
    assert.equal(m.geometry,next.geometry);
    assert.equal(m.material,next.material);
    assert.equal(m.geometry.groups.length,0);
    assert.ok(m.geometry.index.count<4200);
    m.geometry.computeBoundingBox();
    const size=m.geometry.boundingBox.getSize(new Vector3());
    assert.ok(size.x>.063 && size.x<.068 && size.z<.068);
    assert.ok(Math.abs(size.y-(smoke?.1285:.0815))<.0001);
  }
});

test('a spinning shell clears a wall and comes to rest on the visible rim at each tick rate',()=>{
  for(const smoke of [true,false])for(const rate of [24,30,60,120,240]) {
    const dt=1/rate, v=new Vector3(.4,0,-.6), start=v.clone();
    const shell=new FlightProp(smoke,v), hit={point:new Vector3(),normal:new Vector3(0,1,0)};
    const reference=shell.body.quaternion.clone();
    for(let i=0;i<rate;i++)shell.tumble(dt,v,null);
    assert.ok(reference.angleTo(shell.body.quaternion)>.5);
    assert.deepEqual(v,start);
    for(const n of [new Vector3(-1,0,0),new Vector3(0,0,1)]) {
      shell.position.copy(n).multiplyScalar(.06);
      shell.tumble(dt,v,{point:hit.point,normal:n});
      assert.ok(clearance(shell,n)>-.0004);
    }
    shell.position.set(0,.06,0);
    for(let i=0;i<2*rate;i++) {
      const before=shell.body.quaternion.clone();
      const centre=shell.position.clone();
      const u=v.clone();
      shell.tumble(dt,v,i%2?null:hit);
      assert.deepEqual(shell.position,centre);
      assert.deepEqual(v,u);
      const gap=clearance(shell,hit.normal);
      assert.ok(gap>-.0004 && gap<.001,smoke+' '+rate+' '+i+' gap '+gap);
      if(i>1.8*rate)assert.ok(before.angleTo(shell.body.quaternion)<1e-4);
      v.multiplyScalar(.6);
    }
    const up=new Vector3(0,1,0).applyQuaternion(shell.body.quaternion);
    if(smoke)assert.ok(Math.abs(up.y)<.001 || up.y>.999);
  }
});

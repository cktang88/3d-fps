import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { extractFaces } from '../lighting/geometry.mjs';
import { furnish } from '../lighting/detail.mjs';
import { layOut } from '../lighting/charts.mjs';

function chart(y=1){
  return {
    n:new THREE.Vector3(0,1,0),origin:new THREE.Vector3(.2,y,.1),
    u:new THREE.Vector3(-.8,0,-.6),v:new THREE.Vector3(-.6,0,.8),
    w:.36,h:.124,density:27
  };
}

// A few dozen switch bases distributed across a rotated work surface.
function fixture(q,d=.005) {
  const faces=[];
  for(let x=.01;x<.35;x+=.019)for(let y=.01;y<.12;y+=.019){
    for(const [dx,dy] of [[0,0],[.003,0],[0,.003]]){
      const p=q.origin.clone().addScaledVector(q.u,x+dx).addScaledVector(q.v,y+dy);
      faces.push(p.x,p.y+d,p.z);
    }
    faces.push(.55,.56,.57);
  }
  return new Float32Array(faces);
}

test('close contact detail is stable under duplicate vertices, translated clutter and negative coordinates',()=>{
  const a=chart(), b=chart(), c=chart(.94), d=chart(1.1);
  const faces=fixture(a), copy=new Float32Array([...faces,...faces]);
  const offset=chart();
  offset.origin.x+=1.4;
  const bulk=chart();
  bulk.h=3;
  bulk.w=4;
  assert.equal(furnish(faces,[a,c,d,bulk,offset],[4,4]),1);
  assert.equal(furnish(copy,[b],[4,4]),1);
  assert.equal(a.density,b.density);
  assert(a.density>=480 && a.density<=640);
  for(const q of [c,d,bulk,offset]) assert.equal(q.density,27);
});

test('extra density respects a map-wide budget, leaving existing fine surfaces alone',()=>{
  const qs=Array.from({length:300},()=>chart());
  const high=chart();
  high.density=800;
  furnish(fixture(high),[...qs,high],[4,4]);
  assert.equal(high.density,800);
  assert(qs.every(q=>q.density>27 && q.density<640));
  const extra=qs.reduce((n,q)=>n+q.w*q.h*(q.density**2-27**2),0);
  assert(extra>1500000 && extra<=1550000);
});

test('contacts admit millimetre occluders without changing the daylight mesh',()=>{
  const g=new THREE.Group();
  const m=new THREE.MeshStandardMaterial();
  const cable=new THREE.Mesh(new THREE.BoxGeometry(.003,.003,.005),m);
  g.add(cable);
  assert.equal(extractFaces(g).length,0);
  assert.equal(extractFaces(g,{fine:true}).length,12*12);
});

test('a plate smaller than 500 cm² is only allocated UV space when it supports objects',()=>{
  const group=new THREE.Group(), m=new THREE.MeshStandardMaterial();
  m.userData.unify={};
  const base=new THREE.Mesh(new THREE.BoxGeometry(.36,.014,.124),m);
  const empty=base.clone();
  empty.name='empty';
  empty.position.x=1;
  group.add(base,empty);
  const q=chart(.007);
  q.u.set(1,0,0);
  q.v.set(0,0,1);
  q.origin.x=-.18;
  q.origin.z=-.062;
  base.position.y=empty.position.y=1;
  q.origin.y+=1;
  group.updateMatrixWorld(true);
  const wall=new THREE.Mesh(new THREE.BoxGeometry(.1,.8,.3),m);
  wall.name='wall';
  group.add(wall);
  const atlas=layOut({group,mapId:'depot'},fixture(q));
  assert.equal(atlas.furnished,1);
  assert.equal(atlas.receivers.size,2);
  const [plate]=atlas.receivers.values();
  assert.equal(plate.filter(v=>v>0).length,8);
});

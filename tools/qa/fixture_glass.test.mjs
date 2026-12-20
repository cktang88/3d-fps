import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshStandardMaterial, Vector3 } from 'three';
import { Level } from '../../src/world/Level.js';
import { fixtureGlass } from '../../src/world/FixtureGlass.js';

function level() {
  const materials={light:fixtureGlass(),lightCool:fixtureGlass(true),other:new MeshStandardMaterial()};
  return Object.assign(Object.create(Level.prototype),{
    mats:{get:key=>materials[key]}, batches:new Map(),
  });
}

test('each diffuser uses one projected coordinate system on all six box faces after rotation',()=>{
  const l=level();
  for(const [a,b,c] of [[1.244,.07,.09],[.077,1.24,.18],[.284,.089,2.73]]) {
    const g=l.box('light',2,3,-1,a,b,c,{rot:.28,nav:false,collide:false,map:false});
    const {position:p,uv}=g.attributes;
    const axis=[a,b,c].map((q,i)=>[q,i]).sort((i,j)=>j[0]-i[0]);
    const matrix=new Vector3();
    for(let i=0;i<p.count;i++){
      matrix.fromBufferAttribute(p,i).sub(new Vector3(2,3,-1)).applyAxisAngle(new Vector3(0,1,0),-.28);
      assert(Math.abs(matrix.getComponent(axis[0][1])*2/axis[0][0]-uv.getX(i))<1e-5);
      assert(Math.abs(matrix.getComponent(axis[1][1])*2/axis[1][0]-uv.getY(i))<1e-5);
    }
  }
  const g=l.beam('light',new Vector3(3,4,1),new Vector3(2.4,4.8,1),.22,.02,{cast:false});
  const {position:p,uv}=g.attributes;
  for(let i=0;i<p.count;i++){
    const v=new Vector3().fromBufferAttribute(p,i).sub(new Vector3(2.7,4.4,1));
    assert(Math.abs(v.dot(new Vector3(-.6,.8,0))*2-uv.getX(i))<1e-5);
  }
  assert.equal(l.batches.size,1);
  assert.equal(l.batches.get(l.mats.get('light')).geos.length,4);
});

test('the lens meets the cap at both ends, including across the texture seam',()=>{
  const l=level();
  for(const segments of [8,12,24]){
    const g=l.cyl('lightCool',new Vector3(0,1,0),new Vector3(0,1.2,0),.052,segments,{r2:.078});
    const {uv}=g.attributes;
    for(let i=0;i<uv.count;i++){
      assert.equal(uv.getX(i),3);
      assert.equal(Math.abs(uv.getY(i)),1);
    }
    for(let i=0;i<=segments;i++) assert.equal(uv.getY(i),-uv.getY(segments+1+i));
  }
  const test=l.cyl('other',new Vector3(0,1,0),new Vector3(0,1.2,0),.052,12);
  assert(Math.abs(test.attributes.uv.getY(0)-.2)<1e-6);
});

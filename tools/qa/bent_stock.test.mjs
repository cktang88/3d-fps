import {bentStock} from '../../src/world/BentStock.js';
import {Vector3 as V,Vector2 as UV} from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
const cases=[
 [[0,.26,0],[0,1.18,0],[2.25,2.8,0],[3.67,2.8,0],[5.8,4.49,0],[5.94,4.49,0],[5.94,3.56,0]],
 [[-12,4.5,-8.26],[-12,4.5,-8.37],[-12.46,4.5,-8.37],[-14.8,3,-8.37],[-17.5,3,-8.37],[-20,.93,-8.37],[-20.3,.93,-8.37],[-20.3,.93,-8.26]],
 [[0,0,0],[0,1,0],[2,1,0],[2,1,1],[2,2,1],[3,2,2]],
 [[0,0,0],[0,1,0],[0,1,0],[0,2,0]],
];
const names=['pitched flights and landing','wall-mounted return','compound bend','duplicate station'];
for(const [i,points] of cases.entries()) test('Round stock maintains gauge and sheet scale on a '+names[i],()=>{
 const sides=12,tile=.86,diam=.0424;
 const g=bentStock(points,diam/2,{tile,sides,bend:.09});
 const {position:p,normal:n,uv}=g.attributes;
 let error=0,minDot=1,ratioLo=1,ratioHi=1;
 const v=i=>new V().fromBufferAttribute(p,i);
 const normal=i=>new V().fromBufferAttribute(n,i);
 const t=i=>new UV().fromBufferAttribute(uv,i).multiplyScalar(tile);
 const cols=sides+1;
 for(let k=0;k<p.count;k++){
   assert.ok(Math.abs(normal(k).length()-1)<1e-5);
   if(k%cols===0){
    assert.ok(v(k).distanceTo(v(k+sides))<1e-7);
    assert.ok(normal(k).distanceTo(normal(k+sides))<1e-7);
    assert.ok(Math.abs(v(k).distanceTo(v(k+sides/2))-diam)<1e-5);
   }
   if(k>=cols)error=Math.max(error,Math.abs(v(k).distanceTo(v(k-cols))-t(k).distanceTo(t(k-cols))));
 }
 for(let k=0;k<g.index.count;k+=3) {
   const [a,b,c]=g.index.array.subarray(k,k+3);
   const dir=v(b).sub(v(a)).cross(v(c).sub(v(a)));
   const area=dir.length();assert.ok(area>1e-10);
   const ratio=t(b).sub(t(a)).cross(t(c).sub(t(a)))/area;
   minDot=Math.min(minDot,dir.normalize().dot(normal(a)));
   ratioLo=Math.min(ratioLo,ratio);ratioHi=Math.max(ratioHi,ratio);
 }
 assert(error<.000008,'Longitudinal texture scale drifts through a bend');
 assert(minDot>.92,'Normal diverges from the geometric face');
 assert(ratioLo>.98 && ratioHi<1.02,'Check UV handedness and area');
});

test('stock needs whole rings and a finite width',()=>{
 const s=cases[0];
 for(const o of [{sides:12.5},{sides:2},{quarter:.5},{quarter:0},{bend:.0212},{tile:Infinity}]) {
  assert.throws(()=>bentStock(s,.0212,o),/Invalid stock/);
 }
 assert.throws(()=>bentStock([[0,0,0],[1,NaN,1],[0,0,1]],.0212),/Invalid stock/);
 assert.throws(()=>bentStock([[0,0,0],[0,0,0]],.0212),/Invalid stock/);
});

test('two bends cannot consume more than the straight available between them',()=>{
 const right=y=>[[0,0,0],[1,0,0],[1,y,0],[2,y,0]];
 assert.throws(()=>bentStock(right(.17),.0212),/Insufficient straight/);
 assert.doesNotThrow(()=>bentStock(right(.18),.0212));
 assert.throws(()=>bentStock([[0,0,0],[.05,0,0],[.05,1,0]],.0212),/Insufficient straight/);
 assert.throws(()=>bentStock([[0,0,0],[1,0,0],[1,.05,0]],.0212),/Insufficient straight/);
 assert.throws(()=>bentStock([[0,0,0],[1,0,0],[0,0,0]],.0212),/Insufficient straight/);
 assert.throws(()=>bentStock([[0,0,0],[1,0,0],[-3,0,.01]],.0212),/Insufficient straight/);
});

test('Both returns leave the seam under the long straight',()=>{
  const g=bentStock([new V(0,0,0),new V(0,1,0),new V(4,1,0),new V(4,0,0)],.0212);
  const {position:p,normal:n}=g.attributes;
  let checked=0;
  for(let k=0;k<p.count;k+=13) {
    if(p.getY(k)>.96 && p.getX(k)>.089 && p.getX(k)<3.911) {
      checked++;
      assert(n.getY(k)<-.999,'Keep the seam off the top of the tube');
    }
  }
  assert.equal(checked,2,'Both tangencies should land on the long run');
});

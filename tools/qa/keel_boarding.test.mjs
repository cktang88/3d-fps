// Swept grips, dimensions and the section at each join. The map tests
// walk both ways through every lane and fire across the same rails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector2, Vector3 } from 'three';
import { boardingRails, flightPlan } from '../../src/world/maps/KeelBoarding.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { sheetWidth } from '../../src/world/RoundStock.js';

test('all three stairs keep a landing and a regular step on both flights', () => {
  for(const s of [-1,0,1]) {
    const {steps,rise,run,landing,dividers,width}=flightPlan(s);
    const riseMm=1000*rise/steps, going=1000*run/steps;
    assert.equal(steps,10);
    assert.equal(riseMm,170);
    assert.equal(going,s?280:255);
    assert(2*riseMm+going>=550 && 2*riseMm+going<=700);
    assert(Math.abs(2*run+landing-(s?8.5:6.5))<1e-6);
    const side=s?width/2:width/2-.135;
    const lines=[-side,...dividers,side];
    for(let j=1;j<lines.length;j++) {
      const clear=lines[j]-lines[j-1]-.0424;
      assert(clear>1.3 && clear<2);
    }
  }
});

test('the grab rails share a smooth ring with each bend and carry a continuous finish', () => {
  for(const s of [-1,0,1]) {
    const layer=new DetailLayer({navGeos:[],game:{physics:{addTrimesh(){}}}});
    boardingRails(layer,s,()=>{},()=>0);
    let count=0;
    for(const [kind,batch] of layer.batches) for(const {geometry:g} of batch) {
      if(g.type!=='BufferGeometry' || !g.userData.detailUV) continue;
      count++;
      const n=10, step=n+1, tile=sheetWidth[kind];
      const pos=i=>new Vector3().fromBufferAttribute(g.attributes.position,i);
      const normal=i=>new Vector3().fromBufferAttribute(g.attributes.normal,i);
      const tex=i=>new Vector2().fromBufferAttribute(g.attributes.uv,i).multiplyScalar(tile);
      const total=g.attributes.position.count;
      assert.equal(total%step,0);
      assert.equal(g.index.count,(total/step-1)*6*n);
      for(let i=0;i<total;i++) {
        if(i%step===0) {
          assert(pos(i).distanceTo(pos(i+n))<.000005);
          assert(normal(i).distanceTo(normal(i+n))<.000005);
          assert(normal(i).y<.001);
        }
        if(i>=step) {
          const d=pos(i).distanceTo(pos(i-step));
          assert(d>.001);
          assert(Math.abs(d-tex(i).x+tex(i-step).x)<.000005);
          assert.equal(tex(i).y,tex(i-step).y);
        }
      }
      for(let i=0;i<g.index.count;i+=3) {
        const [a,b,c]=g.index.array.subarray(i,i+3);
        const surface=pos(b).sub(pos(a)).cross(pos(c).sub(pos(a)));
        const area=tex(b).sub(tex(a)).cross(tex(c).sub(tex(a)));
        assert(Math.abs(area/surface.length()-1)<.01);
        assert(surface.normalize().dot(normal(a))>.92);
      }
    }
    assert.equal(count,s?8:6);
  }
});

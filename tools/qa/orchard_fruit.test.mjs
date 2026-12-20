import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Float32BufferAttribute, Vector3 } from 'three';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { cane } from '../../src/world/maps/OrchardDetail.js';
import { berry } from '../../src/world/maps/OrchardFruit.js';
import { wineBunch } from '../../src/world/maps/OrchardGrapes.js';

test('the hanging load centres below the peduncle and bends the shoot',()=>{
  const d=new DetailLayer({});
  for(const s of [-1,1]) {
    const {fruit,spine,wing,mass}=wineBunch(42+s,s>0);
    const moment=new Vector3();
    for(const p of fruit) {
      assert(spine.includes(p.root)||wing.includes(p.root));
      moment.addScaledVector(p,p.r**3);
    }
    assert(Math.hypot(moment.x,moment.z)<1e-15 && moment.y<0);
    const tip=grams=>cane(d,2,3,2.24,s,.53,grams);
    const bare=tip(0), loaded=tip(mass), heavier=tip(mass+20);
    assert(bare[1]-loaded[1]>.01 && bare[1]-loaded[1]<.02);
    assert(heavier[1]<loaded[1]);
    assert.equal(bare[0],loaded[0]);
    assert.equal(bare[2],loaded[2]);
  }
});

test('two triangles bound each analytic grape for CPU visibility and reconstruct one centre', () => {
  const pos=[], normal=[], uv=[], indices=[];
  for(let i=0;i<16;i++) {
    const radius=.0063+i*.00012, centre=new Vector3(25-i,1.82,19+i*.025);
    berry(pos,normal,uv,indices,...centre.toArray(),radius,i);
    const start=i*4;
    assert.deepEqual(indices.slice(-6),[start,start+1,start+2,start+1,start+3,start+2]);
    const points=new Float32BufferAttribute(pos.slice(-12),3);
    const offsets=new Float32BufferAttribute(normal.slice(-12),3);
    const bounds=new Box3().setFromBufferAttribute(points);
    assert.ok(bounds.getSize(new Vector3()).distanceTo(new Vector3().setScalar(radius*2))<.000005);
    for(let j=0;j<4;j++) {
      const c=new Vector3().fromBufferAttribute(points,j).sub(new Vector3().fromBufferAttribute(offsets,j));
      assert.ok(c.distanceTo(centre)<.000005);
      assert.equal(uv[2*(start+j)],(i%4+.5)*.25);
      assert.equal(uv[2*(start+j)+1],((i>>2)+.5)*.25);
    }
  }
});

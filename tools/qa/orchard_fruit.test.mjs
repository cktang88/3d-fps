import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Float32BufferAttribute, Vector3 } from 'three';
import { berry } from '../../src/world/maps/OrchardFruit.js';

test('two triangles bound each analytic grape for CPU visibility and reconstruct one centre', () => {
  const pos=[], normal=[], uv=[], indices=[];
  for(let i=0;i<16;i++) {
    const radius=.028+i*.0006, centre=new Vector3(25-i,1.82,19+i*.025);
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

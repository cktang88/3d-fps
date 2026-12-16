import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Raycaster, Texture, Vector3 } from 'three';
import { valley } from '../../src/world/maps/OrchardDetail.js';

test('the Orchard hill wraps inward at both loft exits and preserves the village roofline', () => {
  const level = {group:new Group(),valleyAtlas:new Texture()};
  valley(level);
  const ridge = level.group.getObjectByName('estateHorizon');
  const ray = new Raycaster();
  const {position,uv} = ridge.geometry.attributes;
  let villageCrossings = 0;
  for(let i=0;i<position.count;i+=2) {
    for(const j of [i,i+1]){
      assert.ok(Math.abs(Math.hypot(position.getX(j),position.getZ(j))-94)<.001);
    }
    if(i && (uv.getX(i)-.504)*(uv.getX(i-2)-.504)<0 && uv.getY(i)<.38) villageCrossings++;
    if(position.getX(i)>75) {
      assert.equal(position.getY(i+1),40.5);
      assert.equal(uv.getY(i),0);
    }
  }
  assert.equal(villageCrossings,1);
  for(const x of [-6,6]) {
    for(let i=0;i<128;i++){
      const angle=(i+.5)*Math.PI/64;
      ray.set(new Vector3(x,4.67,-13),new Vector3(Math.cos(angle),.06,Math.sin(angle)).normalize());
      const [hit]=ray.intersectObject(ridge);
      assert.ok(hit && hit.uv.y>0 && hit.uv.y<.67);
    }
  }
});

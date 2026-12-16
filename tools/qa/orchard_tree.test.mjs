import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {oliveTree} from '../../src/world/maps/OrchardOlive.js';

test('olive forks start on parent centrelines and the bark wrap has no hard normal seam', () => {
  const trees=[];
  const tips=Array.from({length:10},(_,i)=>new Vector3(1.4*Math.sin(i*2.4),4.6,1.4*Math.cos(i*2.4)));
  oliveTree({mesh(_,g){trees.push(g);}},null,0,0,tips);
  const paths=[];
  for (const g of trees) {
    const {path,radialSegments:n,tubularSegments:m}=g.parameters;
    const {normal,position,uv}=g.attributes;
    if(paths.length) {
      const start=path.getPointAt(0);
      assert.ok(paths.some(points=>points.some(p=>p.distanceTo(start)<.015)), 'unattached branch');
    }
    paths.push(path.getSpacedPoints(200));
    for(let k=0;k<=m;k++) {
      const i=k*(n+1);
      for(const attr of [normal,position]){
        const delta=new Vector3().fromBufferAttribute(attr,i).distanceTo(new Vector3().fromBufferAttribute(attr,i+n));
        assert.ok(delta<.0001);
      }
      assert.ok(Math.abs(uv.getX(i+n)-uv.getX(i)-1)<.00001);
    }
  }
  for(const tip of tips) assert.ok(paths.some(path=>path.at(-1).distanceTo(tip)<.001));
});

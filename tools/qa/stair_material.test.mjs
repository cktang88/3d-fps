import assert from 'node:assert/strict';
import test from 'node:test';
import { Level } from '../../src/world/Level.js';

function cuts(x, angle) {
  const level=new Level({physics:{addTrimesh(){}}},{get:s=>s,surface:()=> 'metal'});
  level.stairs('steel',x,-10,angle,3.4,3.6,8);
  const faces=level.batches.get('steel').geos;
  assert.equal(faces.length,18);
  const phases=[];
  for(const {g} of faces) {
    const {uv,uv1}=g.attributes;
    assert.deepEqual(uv.array,uv1.array);
    // +Y tread and -Z riser in the part's own coordinates.
    const width=start=>Math.abs(uv.getX(start+1)-uv.getX(start));
    assert.ok(Math.abs(width(8)-3.4)<1e-5 && Math.abs(width(20)-3.4)<1e-5);
    assert.ok(Math.abs(Math.abs(uv.getY(8)-uv.getY(10))-8/18)<1e-5);
    const phase=x=>x-Math.floor(x);
    phases.push([phase(uv.getX(20)),phase(uv.getY(20))]);
  }
  for (const [i,q] of phases.entries()) for(const p of phases.slice(0,i)) {
    const dist=x=>Math.abs(x-Math.round(x));
    assert.ok(Math.hypot(dist(q[0]-p[0]),dist(q[1]-p[1]))>.1,'coincident scratches');
  }
  return phases;
}

test('closed flights retain one-metre texel scale while using distinct cuts on successive treads',()=>{
  const side=cuts(20,-Math.PI/2);
  assert.deepEqual(side,cuts(20,-Math.PI/2));
  assert.notDeepEqual(side,cuts(-20,Math.PI/2));
  cuts(0,0);
});

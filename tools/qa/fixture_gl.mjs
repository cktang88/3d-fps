// node tools/qa/fixture_gl.mjs
import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const readings=await renderStage('tools/qa/fixture_stage.js',()=>stage.readFixtures());
for(const [i,r] of readings.entries()){
  console.log(i%2?'cylinder':'panel', i<2?'warm':'cool', r);
  assert(r.covered>36000);
  assert(r.bright<.42 && r.high>.01);
  for(let c=0;c<3;c++) assert(r.rim[c]<r.flank[c] && r.flank[c]<r.centre[c]);
  assert.equal(r.centre[0]>r.centre[2],i<2);
}

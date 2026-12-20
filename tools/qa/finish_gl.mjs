// node tools/qa/finish_gl.mjs
import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const {samples:s,error}=await renderStage('tools/qa/finish_stage.js',()=>stage.examine());
console.log(s,error);
assert.ok(error<1e-5,'equal grain after undoing position quantization');
const [r,g,b]=s.AK47LaminatedWoodPBR;
assert.ok(r>.15&&r<.24&&g>.04&&g<.07&&b>.01&&b<.03);
assert.ok(s.AK47BakeliteMagazine[1]<g*.8);
assert.ok(s.AK47BluedReceiverSteel[0]<.055&&s.AK47BluedReceiverSteel[2]>.035);
assert.ok(s.M_M4A1[1]>.032&&s.M_M4A1[1]<.05);
assert.ok(s.gun_atlas[1]>.014&&s.gun_atlas[1]<.036);
assert.ok(Object.values(s).every(a=>a[3]>.398&&a[3]<.65));

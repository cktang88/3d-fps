import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';
const results=await renderStage('tools/qa/site_weather_stage.js',()=>stage.survey());
console.log(results);
const {wall,protected:lee,street,kerb,under,deck}=results;
assert(wall[0]>lee[0]*2 && wall[5]-wall[4]>.08,'exposed fronts need irregular splash');
assert(wall[1]>lee[1]*3 && street[1]>under[1]*3,'shelter should keep water off');
assert(kerb[2]>.8 && street[2]===0 && deck[2]===0,'raised edges on the same level only');
assert(under[3]<.05 && deck[3]>.99 && street[3]>.99,'roofs shelter the ground, leaving their tops exposed');

// Check full and low presets against a 90° sweep of the world normal.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';
const data=await readFile('public/assets/textures/wear.webp','base64');
const samples=await renderStage('tools/qa/weather_stage.js',d=>stage.examine(d),data);
console.log(samples);
for (const a of samples) {
  if(a.mode==='reflection'){
    assert(a.maxStep<.011 && a.worst<.001, 'Hard cutoff in reflection occlusion');
    continue;
  }
  if(a.mode==='planes'){
    assert(a.corr.every(r=>Math.abs(r)<.3),'Matching gaps in paint on parallel sheets');
    continue;
  }
  assert(a.spread>.01, 'Missing surface variation');
  assert(a.max<.004 && !a.errors,'Projection cut through a surface');
}

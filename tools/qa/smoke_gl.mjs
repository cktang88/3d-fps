// node tools/qa/smoke_gl.mjs
import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const {day,room,night,inside,pooled,coverage,comparisons}=await renderStage('tools/qa/smoke_stage.js',()=>stage.examine());
console.log({inside,pooled,coverage,comparisons});
assert.equal(comparisons.n,1024);
assert(comparisons.opaque>190 && comparisons.opaque<330,'Exercise both the body and the open air');
assert.equal(comparisons.missed,0,'Bot can see a person through dense smoke');
assert.equal(comparisons.excess,0,'Bot lost the target in clear air');
assert(comparisons.highestMiss<.515,'Rendered opacity where the AI can still see');
assert(pooled,'Reuse the mesh and re-evaluate the new light at each throw');
assert(coverage>32000,'Handheld and released shells share a visible scale');
assert(inside.every(a=>a>.85 && a<=1.001),'Keep the centre opaque when turning in smoke');
for (const [name,take] of Object.entries({day,room,night})) {
  const {n,calls,m,sd,opacity,samples}=take;
  console.log(name,{calls,n,m,sd,opacity});
  assert.equal(calls,1,'Draw all five layers in one batch');
  assert(n>11500 && n<21000,'Retain an opaque core');
  assert(Math.abs(opacity/25831.9-1)<.06,'Whole cloud coverage at the reference eye');
  assert(sd/m>.12 && sd/m<.65,'Maintain variation inside the opaque body');
  assert.equal(samples.length,64);
  assert(samples[32]>.99 && samples[0]<.01 && samples.at(-1)<.01);
  assert(samples.every((s,i)=>Math.abs(s-day.samples[i])<2e-5),'Lighting cannot change sight lines');
}
assert(day.m>.15 && day.m<.39,'Sunlit smoke');
assert(room.m<day.m*.43 && room.m>day.m*.08,'Shelter the cloud from direct sun');
assert(night.m<room.m*.15 && night.m>.0005,'Dark-adapted scene');

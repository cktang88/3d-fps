// node tools/qa/daylight_gl.mjs [--json]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderStage } from './render_stage.mjs';
import skies from '../../src/render/skies.versions.js';

const archives={};
for(const key of Object.keys(skies)) archives[key]=await readFile('public/assets/skies/'+key+'.bin','base64');
const scenarios=['depot','keel','caldera','saffron','orchard'].flatMap(id=>
  [['day','clear'],['day','mist'],['day','rain'],['dawn','clear'],['dusk','clear']].map(s=>[id,...s]));
const out=await renderStage('tools/qa/daylight_stage.js',d=>stage.measure(d),{archives,scenarios});
if(process.argv.includes('--json')) console.log(JSON.stringify(out,null,2));
else {
  console.log('Map       time  sky    full/shade   EV   toward  away  relative shade R/G/B');
  for (const row of out) {
    const {id,timeOfDay,weather,ratio,stops,toward,away,relative}=row;
    console.log(id.padEnd(9),timeOfDay.padEnd(5),weather.padEnd(6),
      ...[ratio,stops,toward,away].map(v=>v.toFixed(3).padStart(6)),relative.map(v=>v.toFixed(2)).join('/'));
  }
}
// Reference values for a horizontal 18% card from the original fully
// illuminated field. Preserve its white point and luminance as light moves
// between the sun and sky. Contrast bands are specific to these skies.
const field={
  depot:   [[.268,.279,.298],2.65,2.85],
  caldera: [[.268,.279,.298],2.65,2.85],
  orchard: [[.399,.365,.339],3.42,3.70],
  saffron: [[.367,.354,.351],3.31,3.60],
  keel:    [[.247,.279,.336],2.17,2.40],
};
for (const {id,timeOfDay,weather,ratio,up,back,sun,energy,sine,relative} of out) {
  const msg=[id,timeOfDay,weather].join(' ');
  assert(Number.isFinite(ratio)&&ratio>=1,msg+' nonnegative beam');
  // Three r186 applies Schlick inside RE_Direct_Physical, after selecting
  // dielectric albedo. View direction coincides with the card normal.
  const vh=Math.sqrt((1+sine)*.5);
  const scatter=.96*(1-2**((-5.55473*vh-6.98316)*vh));
  for(let c=0;c<3;c++) {
    assert(Math.abs(up.albedo[c]-.18)<.0001,msg+' neutral albedo');
    assert(Math.abs(up.sun[c]-up.albedo[c]*sun[c]*energy*sine*scatter/Math.PI)<.0002,msg+' direct term');
    assert(up.sky[c]>.02 && Number.isFinite(up.lit[c]),msg+' valid sky');
    assert(Math.abs(back.sun[c])<1e-6,msg+' back face');
  }
  if (weather==='rain') assert(ratio<1.1,msg+' shaded value close to full light');
  if (weather==='clear' && timeOfDay==='day') {
    const [white,min,max]=field[id];
    assert(ratio>min && ratio<max,msg+' sun / sky');
    assert(up.full.every((x,c)=>Math.abs(x/white[c]-1)<.015),msg+' full diffuse light');
    assert(relative[0]>.84 && relative[0]<.97 && relative[2]>1.1 && relative[2]<1.38,msg+' shade hue');
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { measureSky } from '../lighting/sky_meter.mjs';

const h=256, w=2*h;
function field(power=1) {
  const data=new Float32Array(w*h*4);
  for (let i=0; i<w*h/2; i++) {
    data[4*i]=.5*power;
    data[4*i+1]=power;
    data[4*i+2]=1.25*power;
  }
  data.fill(800,w*h*2);
  return {width:w,height:h,data};
}
const near=(a,b,eps=1e-4)=>assert(Math.abs(a-b)<eps, a+' ≠ '+b);

test('A uniform upper hemisphere gives full horizontal irradiance and half on an upright card, with ground excluded',()=>{
  const m=measureSky(field());
  near(m.front,.5);
  near(m.back,.5);
  near(m.fraction,0);
  near(m.ratio,1);
  near(m.full[0][0],.5);
  near(m.full[0][1],1);
  near(m.full[0][2],1.25);
});

test('Move the sun across the panorama seam and change exposure. Recovered beam, elevation and ratios agree',()=>{
  const axis=53, step=Math.PI/h;
  const y=Math.cos((axis+.5)*step), omega=(Math.cos(axis*step)-Math.cos((axis+1)*step))*step;
  for (const [bearing,power] of [[0,1],[w-1,.25],[117,8]]) {
    const src=field(power);
    // Synthetic disc with integrated contribution 3x the open zenith card.
    const k=3*Math.PI/(omega*y), rgb=[.5,1,1.25];
    for (let i=0;i<3;i++) src.data[4*(axis*w+bearing)+i]+=k*power*rgb[i];
    const m=measureSky(src);
    near(m.stops,2);
    near(m.fraction,.75);
    near(m.ratio,4);
    near(m.back,.125);
    near(m.front,(.5+3*Math.tan((axis+.5)*step))/4);
    near(m.elevation,90-(axis+.5)*180/h);
    m.diffuse[0].forEach((v,i)=>near(v/power,rgb[i]));
    m.relative.forEach(v=>near(v,1));
  }
});
test('Reject cropped, dark and undersampled skies',()=>{
  assert.throws(()=>measureSky({...field(),height:128}),/panorama/);
  assert.throws(()=>measureSky(field(0)),/No light/);
  assert.throws(()=>measureSky(field(),.02),/too small/);
});

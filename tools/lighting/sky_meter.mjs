// Estimate relative incident light on matte cards from a latitude/longitude
// Radiance capture. Use the full linear source before sky compression, solar
// disc replacement, a view transform or any white balance applied in game.
// node tools/lighting/sky_meter.mjs <path/to/*_puresky_2k.hdr> ...
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const rad = Math.PI / 180;
const luma = ([r,g,b]) => .2126*r+.7152*g+.0722*b;
const black = () => [0,0,0];
const add = (a,b,k) => a.map((v,i) => v+b[i]*k);
const div = (a,k) => a.map(v => v/k);

// HDRLoader.parse returns north first for the standard -Y +X scan direction.
// Accept only unrotated captures with the horizon halfway up. The measured
// direction of peak radiance provides a common bearing for two vertical cards.
// A 2° mask includes flare around the 0.53° disc. Fill it with the mean
// radiance of its 2–4° annulus to separate beam from sky. A bright cloud can
// be the maximum in an overcast shot. Report the concentration and residual
// beam fraction in that case too. No absolute luminance calibration assumed.
export function measureSky({data,width:w,height:h}, degrees = 2) {
  if (w!==h*2 || data.length!==w*h*4 || h%2) throw Error('Expected a 2:1 RGBA panorama with even height');
  if (!(degrees > 0 && degrees < 15)) throw Error('Invalid angular aperture');
  const n=w*h/2, step=Math.PI/h, cut=Math.cos(degrees*rad), outer=Math.cos(2*degrees*rad);
  if (degrees*rad<step) throw Error('Panorama is too small for this aperture');
  let best=-Infinity, index=0;
  for (let i=0; i<n*4; i+=4) {
    const y=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    if (y > best) { best=y; index=i/4; }
  }
  if (!(best>0)) throw Error('No light on the upper hemisphere');
  const theta=(Math.floor(index/w)+.5)*step, meridian=index%w;
  const ySun=Math.cos(theta), xSun=Math.sin(theta);
  const sum=[black(),black(),black()], hole=[black(),black(),black()], aperture=black();
  const along=Float64Array.from({length:w},(_,x)=>Math.cos((x-meridian)*step));
  const halo=black(), k=black();
  let weight=0;
  for (let row=0; row<h/2; row++) {
    const a=(row+.5)*step, dOmega=step*(Math.cos(row*step)-Math.cos((row+1)*step));
    const y=Math.cos(a), radius=Math.sin(a);
    k[0]=dOmega*y;
    for (let j=0; j<w; j++) {
      const p=4*(row*w+j), x=radius*along[j], dot=x*xSun+y*ySun;
      k[1]=dOmega*Math.max(0,x); k[2]=dOmega*Math.max(0,-x);
      if (dot<cut && dot>=outer) {
        weight+=dOmega;
        for (let c=0; c<3; c++) halo[c]+=dOmega*data[p+c];
      }
      for (let m=0; m<3; m++) {
        if (!k[m]) continue;
        const into=dot>=cut ? hole[m] : sum[m];
        if (dot>=cut) aperture[m]+=k[m];
        for (let c=0; c<3; c++) into[c]+=k[m]*data[p+c];
      }
    }
  }
  if (!weight || !aperture[0]) throw Error('Panorama is too small for this aperture');
  const annulus=div(halo,weight);
  const full=sum.map((s,i)=>div(add(s,hole[i],1),Math.PI));
  const diffuse=sum.map((s,i)=>div(add(s,annulus,aperture[i]),Math.PI));
  const [top,front,back]=full.map(luma), sky=luma(diffuse[0]);
  if (!(sky>0)) throw Error('No skylight');
  return {
    elevation:90-theta/rad, concentration:best/sky, fraction:1-sky/top,
    ratio:top/sky, stops:Math.log2(top/sky), full, diffuse,
    front:front/top, back:back/top, relative:diffuse[0].map((v,c)=>(v/sky)/(full[0][c]/top))
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const loader=new HDRLoader().setDataType(FloatType);
  const args=process.argv.slice(2), json=args.includes('--json');
  const rows=[];
  for (const file of args.filter(s=>s!=='--json')) {
    const bytes=await readFile(file);
    if (!/\n-Y \d+ \+X \d+\s/.test(bytes.toString('ascii',0,512))) throw Error('Unsupported orientation '+file);
    const source=loader.parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    const row=measureSky(source);
    rows.push({file:basename(file,'.hdr'), ...row, small:measureSky(source,1).ratio, wide:measureSky(source,3).ratio});
  }
  if (json) console.log(JSON.stringify(rows,null,2));
  else {
    console.log('Capture                            deg peak/sky    sun/sky     EV       ±1° range  toward   away    shade ΔR:G:B');
    for (const a of rows.sort((a,b)=>b.ratio-a.ratio)) {
      const f=(x,n=2)=>x.toFixed(n);
      console.log(a.file.padEnd(33), f(a.elevation,1).padStart(5),f(a.concentration,0).padStart(8),
        f(a.ratio).padStart(9),f(a.stops).padStart(6), (f(a.small)+' – '+f(a.wide)).padStart(15),
        f(a.front).padStart(7),f(a.back).padStart(6), '  '+a.relative.map(x=>f(x)).join('/'));
    }
  }
}

// Bake once with Node + ffmpeg. RGB data, never sRGB. The sampler wraps at
// the tile edges so every brush stroke, including its fringe, wraps too.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const size = 512;
const data = new Uint8Array(size * size * 3);
let seed = 0x771dd30;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
const signed = () => random() * 2 - 1;

function dab(x, y, radius, strength, channel) {
  for (let j = Math.floor(y-radius); j <= y+radius; j++) {
    for (let i = Math.floor(x-radius); i <= x+radius; i++) {
      const d = Math.hypot(x-i, y-j);
      if (d >= radius) continue;
      const k = 3 * ((j & (size-1)) * size + (i & (size-1))) + channel;
      data[k] = Math.max(data[k], Math.round(strength * Math.min(1, (radius-d)*1.6)));
    }
  }
}

// Scuffs come in broken, nearly parallel families. Oxidized cuts (red)
// have a narrow polished lip (green) slightly to one side.
for (let i = 0; i < 144; i++) {
  const x = random()*size, y = random()*size;
  const a = signed() * (i % 4 ? 0.35 : Math.PI), dx = Math.cos(a), dy = Math.sin(a);
  const span = 4 + 49 * random()**3;
  const count = 1 + Math.floor(6 * random()**2);
  for (let n = 0; n < count; n++) {
    const offset = signed()*5, start = signed()*span*0.5;
    const length = span * (0.45 + random()), r = 0.55 + random()**3;
    const intensity = 45 + random()*205;
    for (let k = 0; k < length; k += 0.65) {
      const pressure = Math.sin(Math.PI*k/length) * (0.6 + 0.4*random());
      if (random() < 0.14) continue;
      const lateral = offset + k*k*0.0007 + signed()*0.16;
      const u = x + (start+k)*dx - lateral*dy, v = y + (start+k)*dy + lateral*dx;
      dab(u, v, r, intensity*pressure, 0);
      dab(u+dy*r, v-dx*r, 0.88, intensity*pressure, 1);
    }
  }
}

// Pitting, chipped islands and dried drip trails. Broad residue (blue)
// dulls the surface around the small bright spots of newly exposed metal.
for (let i = 0; i < 188; i++) {
  const x = random()*size, y = random()*size, radius = 1 + 8*random()**2;
  for (let n = 0; n < 28; n++) {
    const u = x + radius*signed()*random(), v = y + 0.65*radius*signed()*random();
    const width = 0.38 + random()**4 * radius*0.42;
    dab(u,v,width*1.8,35+80*random(),2);
    dab(u,v,width,60+190*random(),n%4 ? 0 : 1);
  }
  if (i%5) continue;
  const run = 4 + 40*random()**2;
  for (let t=0; t<run; t++) {
    const u=x+0.38*Math.sin(t*0.37), density=(1-t/run)**0.7;
    dab(u,y+t,1.1+2*density,142*density,2);
    dab(u,y+t,0.83,165*density,0);
  }
}
const out = fileURLToPath(new URL('../public/assets/textures/wear.webp', import.meta.url));
execFileSync('ffmpeg', ['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',size+'x'+size,
  '-i','pipe:0','-frames:v','1','-c:v','libwebp','-lossless','1','-y',out], { input:data });

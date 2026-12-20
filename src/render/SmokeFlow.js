import * as THREE from 'three';

// Two decorrelated, tileable scalar fields in a shared 64 KiB tile.
// Interpolate the coarse octaves once, then let hardware filter all
// three axes while the eddies move through the cloud.
export const smokeOuter = 1.69;
const side=32, mask=side-1;
let flow;
export function smokeFlow() {
  if (flow) return flow;
  const data=new Uint8Array(side**3*2);
  const lattice=new Float32Array(side**3);
  let seed=36871;
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>t*t*(3-2*t);
  function plane(x,y,z,mask,u,v) {
    const a=x & mask, b=(x+1) & mask;
    const r=((y & mask)+z*side)*side, s=(((y+1)&mask)+z*side)*side;
    return mix(mix(lattice[r+a],lattice[r+b],u),mix(lattice[s+a],lattice[s+b],u),v);
  }
  function sample(x,y,z,period) {
    const step=side/period;
    const i=Math.floor(x/step), j=Math.floor(y/step), k=Math.floor(z/step);
    const u=smooth(x/step-i), v=smooth(y/step-j), w=smooth(z/step-k);
    return mix(plane(i,j,k,period-1,u,v),plane(i,j,(k+1)%period,period-1,u,v),w);
  }
  for(let channel=0;channel<2;channel++) {
    for(let i=0;i<lattice.length;i++)
      lattice[i]=((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)-.5;
    let offset=channel;
    for(let z=0;z<side;z++)for(let y=0;y<side;y++)for(let x=0;x<side;x++) {
      const n=sample(x,y,z,4)+.52*sample(x,y,z,8)+.29*sample(x,y,z,16);
      data[offset]=Math.round(THREE.MathUtils.clamp(128+206*n,0,255));
      offset+=2;
    }
  }
  flow=new THREE.Data3DTexture(data,side,side,side);
  flow.format=THREE.RGFormat;
  flow.wrapS=flow.wrapT=flow.wrapR=THREE.RepeatWrapping;
  flow.minFilter=flow.magFilter=THREE.LinearFilter;
  flow.needsUpdate=true;
  return flow;
}

// Trilinear, repeating RG8, including the half-texel origin of
// texture(eddies,uvw). Only evaluated for rays meeting a cloud's edge.
function read(x,y,z,channel=0) {
  const data=smokeFlow().image.data;
  x=x*side-.5; y=y*side-.5; z=z*side-.5;
  const i=Math.floor(x), j=Math.floor(y), k=Math.floor(z);
  const u=x-i, v=y-j, w=z-k;
  const a=i&mask, b=(i+1)&mask;
  let n=0;
  for(let dz=0;dz<2;dz++) {
    const row=((k+dz)&mask)*side*side;
    const r=row+(j&mask)*side, s=row+((j+1)&mask)*side;
    const lo=data[(r+a)*2+channel]*(1-u)+data[(r+b)*2+channel]*u;
    const hi=data[(s+a)*2+channel]*(1-u)+data[(s+b)*2+channel]*u;
    n+=((1-v)*lo+v*hi)*(dz?w:1-w);
  }
  return n/255;
}

// Distort the top much more than the band that obscures the lane. This
// also keeps the outline of an indoor cloud inside the sampled walls.
export function smokeDistance(d,x,y,z,time) {
  if (d<=.41) return d;
  const u=.34*x-.011*time, v=.34*y-.031*time, w=.34*z-.003*time;
  const n=read(u,v,w)-.5;
  const rim=THREE.MathUtils.smoothstep(d,.41,.95);
  const top=THREE.MathUtils.smoothstep(y,-.25,.84);
  const folds=read(2.45*u+.17,2.45*v-.027*time,2.45*w+.21)-.5;
  const fine=read(2.45*u+.17,2.45*v-.027*time,2.45*w+.21,1)-.5;
  const rise=top*(-.018+.19*x+.83*n+.55*folds);
  return d-rim*THREE.MathUtils.clamp(.66*n+.37*folds+rise+.35*fine,-.43,.43);
}

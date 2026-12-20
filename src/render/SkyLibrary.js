import * as THREE from 'three';
import { clampedHDR } from '../world/LevelEnv.js';
import versions from './skies.versions.js';

// Static CC0 photographs, oriented at build time. Keep only three upper
// hemispheres per site. All fit in less bandwidth than one original HDRI.
const width = 2048, height = 1024, N = width * height / 2;
const luma = Float32Array.from({length:1024}, (_,i)=>2**((i-720)/80));
const ratio = Float32Array.from({length:256}, (_,i)=>2**((i-128)/60));

export function decodeSky(bytes) {
  if (bytes.length !== 16+N*2+N/2 || String.fromCharCode(...bytes.subarray(0,4)) !== 'SK01') return;
  const dv = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const phi = dv.getFloat32(4,true), el = dv.getFloat32(8,true);
  if (!(Math.abs(phi)<=Math.PI && el>0 && el<=Math.PI/2)) return;
  const y = new Uint16Array(N);
  for (let j=0;j<N;j+=width) {
    let prev=0;
    for (let i=16+j; i<16+j+width; i++) {
      const diff = ((bytes[i+N]<<8 | bytes[i])<<16)>>16;
      prev+=diff;
      if (prev<0 || prev>=luma.length) return;
      y[i-16]=prev;
    }
  }
  const r=new Uint8Array(N/4), b=new Uint8Array(N/4);
  let j=16+2*N;
  for (const channel of [r,b]) {
    let sum=0;
    for (let i=0;i<channel.length;i++) channel[i]=(sum=(sum+bytes[j++])&255);
  }
  return { phi,el,y,r,b };
}

function fill(image, record, mapId) {
  const half=THREE.DataUtils.toHalfFloat, one=half(1);
  let c=0;
  const {y,r,b}=record;
  for (let row=0;row<height/2;row+=2) for (let i=0;i<width;i+=2) {
    const u=ratio[r[c]], v=ratio[b[c++]];
    const green=1/(.2126*u+.7152+.0722*v);
    for(let j=0;j<2;j++) for(let k=0;k<2;k++) {
      const pixel=(row+j)*width+i+k, g=luma[y[pixel]]*green;
      const p=pixel*4;
      image[p]=half(g*u);
      image[p+1]=half(g);
      image[p+2]=half(g*v);
      image[p+3]=one;
    }
  }
  // The mirrored underbelly of a pure-sky panorama would put a second
  // cloud deck under the street. Give off-site reflections a ground return.
  const ground = mapId==='keel' ? [.54,.61,.68] :
    mapId==='saffron' || mapId==='orchard' ? [.255,.20,.145] : [.108,.107,.10];
  for (let j=0;j<height/2;j++) {
    const row=(height/2+j)*width*4;
    const t=.15+.85*THREE.MathUtils.smoothstep(j,0,36);
    if (j>36) {
      image.copyWithin(row,row-width*4,row);
      continue;
    }
    for (let x=0;x<width;x++) {
      const above=(height/2-1)*width*4+x*4, at=row+x*4;
      for (let k=0;k<3;k++) {
        const sky=THREE.DataUtils.fromHalfFloat(image[above+k]);
        image[at+k]=half(THREE.MathUtils.lerp(sky,ground[k],t));
      }
      image[at+3]=one;
    }
  }
}

export function skyTexture(record, mapId) {
  const data=new Uint16Array(width*height*4);
  fill(data,record,mapId);
  const texture=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.HalfFloatType);
  texture.flipY=true;
  texture.colorSpace=THREE.LinearSRGBColorSpace;
  texture.mapping=THREE.EquirectangularReflectionMapping;
  texture.magFilter=texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

async function getSky(id, signal) {
  const response=await fetch('./assets/skies/'+id+'.bin?v='+versions[id].version,{signal});
  if (!response.ok || !response.body) throw Error('Missing sky '+id);
  const raw=response.body.pipeThrough(new DecompressionStream('gzip'));
  const sky=decodeSky(new Uint8Array(await new Response(raw).arrayBuffer()));
  if (!sky) throw Error('Invalid sky '+id);
  return sky;
}

export function skyKind(mapId, time, weather) {
  if (weather==='rain') return 'overcast';
  if (time!=='day') return 'morning';
  return mapId==='saffron' || mapId==='orchard' ? 'cumulus' : 'cirrus';
}

export async function loadSkyLibrary(mapId, budget=6000) {
  if (mapId==='tideway' || typeof DecompressionStream==='undefined') return;
  const day=skyKind(mapId,'day','clear');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),budget);
  try {
    const records={};
    await Promise.all([day,'morning','overcast'].map(async id=>{
      records[id]=await getSky(id,controller.signal);
    }));
    if (controller.signal.aborted) return;
    const hdr=skyTexture(records[day],mapId);
    return { records, hdr, kind:day };
  } catch {
    controller.abort();
  } finally {
    clearTimeout(timer);
  }
}

// Convolve only at boot and on a change of cloud photograph, never in play.
// Release the previous render target, including its framebuffer. Both scenes
// point at the same result. No material needs a different sampler variant.
export function filterEnvironment(level, hdr, prepared) {
  const renderer=level.game.renderer;
  const source=prepared ?? clampedHDR(hdr,6,renderer.gpuInfo?.software);
  const pmrem=new THREE.PMREMGenerator(renderer.renderer);
  const previous=level.filteredSky;
  try {
    const target=pmrem.fromEquirectangular(source);
    level.filteredSky=target;
    renderer.scene.environment=target.texture;
    if (renderer.viewScene) renderer.viewScene.environment=target.texture;
    previous?.dispose();
  } finally {
    source.dispose();
    pmrem.dispose();
  }
}

export function selectSky(level, time, weather) {
  const library=level.skyLibrary;
  if (!library) return;
  const kind=skyKind(level.mapId,time,weather);
  if (kind===library.kind) return;
  const {hdr,records}=library;
  fill(hdr.image.data,records[kind],level.mapId);
  hdr.needsUpdate=true;
  filterEnvironment(level,hdr);
  library.kind=kind;
}

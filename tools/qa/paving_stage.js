import * as T from 'three';
import { Materials } from '../../src/world/Materials.js';
import { worldUV } from '../../src/world/Geo.js';
import { PAVING_WIDTH } from '../../src/world/Paving.js';
import { surfaceNoise } from '../../src/world/SurfaceNoise.js';

const w=512, h=448, ppm=128;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function correlation(a,x,y) {
  const m=mean(a);
  let aa=0,bb=0,ab=0;
  for(let j=0;j<h-y;j++) for(let i=0;i<w-x;i++) {
    const u=a[j*w+i]-m,v=a[(j+y)*w+i+x]-m;
    aa+=u*u;bb+=v*v;ab+=u*v;
  }
  return ab/Math.sqrt(aa*bb);
}

export async function measure(images) {
  const loader=new T.TextureLoader(), set={};
  for(const [field,bytes] of Object.entries(images)) {
    const map=await loader.loadAsync('data:image/webp;base64,'+bytes);
    if(field==='map') map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=8;
    set[field]=map;
  }
  const noise=new T.DataTexture(surfaceNoise(),512,512);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=noise.needsUpdate=true;
  Materials.unify.uNoise.value=noise;
  const assets={materialsets:{},texture:async()=>new T.Texture(),
    materialSet(name){this.materialsets[name]=name==='PavingStones138'?set:{};}};
  const mats=new Materials(assets);
  await mats.load();
  const paving=mats.get('paving');
  const r=new T.WebGLRenderer(),scene=new T.Scene(),sun=new T.DirectionalLight(0xffffff,1.6);
  sun.position.set(.3,.5,1);
  scene.add(sun,sun.target,new T.HemisphereLight(0xffffff,0xffffff,1.6));
  const target=new T.WebGLRenderTarget(w,h,{type:T.FloatType});
  r.setRenderTarget(target);
  const pixels=new Float32Array(w*h*4);
  const camera=new T.OrthographicCamera(-w/2/ppm,w/2/ppm,h/2/ppm,-h/2/ppm,.01,40);
  camera.up.set(0,0,-1);
  const pavingPatch=new T.Group();
  scene.add(pavingPatch);
  function patch(x,width) {
    const g=new T.PlaneGeometry(width,12).rotateX(-Math.PI/2).translate(x,0,0);
    worldUV(g,PAVING_WIDTH);
    pavingPatch.add(new T.Mesh(g,paving));
  }
  function read(x,eye,z=0) {
    camera.position.set(x,eye,z);
    camera.lookAt(x,0,0);
    r.render(scene,camera);
    r.readRenderTargetPixels(target,0,0,w,h,pixels);
    return Float32Array.from({length:w*h},(_,k)=>{
      const i=4*k;
      return 255*Math.sqrt(Math.max(0,.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]));
    });
  }
  const freq=a=>[correlation(a,160,0),correlation(a,0,320)];
  patch(0,12);
  const mode=Materials.unify.uUnifyMode;
  mode.value=2;
  const control=read(0,12);
  mode.value=1;
  const lite=read(0,12);
  mode.value=0;
  const mid=read(0,12),pan=read(1/ppm,12),close=read(0,1.67),angle=read(0,1.67,2.6);
  pavingPatch.clear();
  patch(-3,6);patch(3,6);
  const split=read(0,1.67),errors=[],seam=[];
  for(let j=0;j<h;j++) for(let i=0;i<w-1;i++) {
    const k=j*w+i;
    errors.push(Math.abs(mid[k+1]-pan[k]));
    if(Math.abs(i-w/2)<3)seam.push(Math.abs(close[k]-split[k]));
  }
  const sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)));};
  const stats={control:freq(control),full:freq(mid),lite:mean(lite),seam:Math.max(...seam),
    deviation:[sd(close),sd(mid),sd(angle)],pan99:errors.sort((a,b)=>a-b)[Math.floor(.99*errors.length)],
    relief:mean(close.map((v,i)=>Math.abs(v-mid[i])))};
  target.dispose();r.dispose();
  return stats;
}

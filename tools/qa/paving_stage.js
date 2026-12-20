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

const scans={
  paving:['PavingStones138',PAVING_WIDTH],
  concreteFloor:['concrete_floor',2],
  concrete:['Concrete034',1],
  concreteDirty:['Concrete047A',2],
  ground:['Ground110',2],
  tiles:['Tiles139',1.5],
};
export async function measure(images,key='paving') {
  const [source,pitch]=scans[key];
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
    materialSet(name){this.materialsets[name]=name===source?set:{};}};
  const mats=new Materials(assets);
  await mats.load();
  const paving=mats.get(key);
  const stock=paving.clone();
  stock.name='control';
  delete stock.userData.unify;
  mats.applyUnify(stock,paving.userData.unify);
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
    worldUV(g,pitch);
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
  const freq=a=>[correlation(a,pitch*ppm,0),correlation(a,0,pitch*ppm/set.map.repeat.y)];
  patch(0,12);
  const mode=Materials.unify.uUnifyMode;
  mode.value=2;
  const control=read(0,12);
  mode.value=1;
  const lite=read(0,12);
  mode.value=0;
  const mid=read(0,12),pan=read(1/ppm,12),close=read(0,1.67),angle=read(0,1.67,2.6);
  pavingPatch.children[0].material=stock;
  const reference=read(0,12),referencePan=read(1/ppm,12),baseError=[];
  pavingPatch.clear();
  patch(-3,6);patch(3,6);
  const split=read(0,1.67),errors=[],seam=[];
  for(let j=0;j<h;j++) for(let i=0;i<w-1;i++) {
    const k=j*w+i;
    baseError.push(Math.abs(reference[k+1]-referencePan[k]));
    errors.push(Math.abs(mid[k+1]-pan[k]));
    if(Math.abs(i-w/2)<3)seam.push(Math.abs(close[k]-split[k]));
  }
  const sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)));};
  const stats={control:freq(control),full:freq(mid),lite:mean(lite),stock:freq(reference),
    stockPan99:baseError.sort((a,b)=>a-b)[Math.floor(.99*baseError.length)],
    brightness:mean(mid)/mean(reference),variation:sd(mid)/sd(reference),seam:Math.max(...seam),
    deviation:[sd(close),sd(mid),sd(angle)],pan99:errors.sort((a,b)=>a-b)[Math.floor(.99*errors.length)],
    relief:mean(close.map((v,i)=>Math.abs(v-mid[i])))};
  if (key==='tiles') {
    // Compare adjacent pairs of texel columns at the actual grout
    // centre and one eighth of a tile on either side.
    const grooves=[],face=[];
    for(let x=32;x<w-4;x+=32) for(let y=4;y<h-4;y++){
      const k=w*y+x;
      grooves.push(.5*(mid[k]+mid[k-1]));
      face.push(.5*(mid[k+4]+mid[k-5]));
    }
    stats.grout=mean(grooves)/mean(face);
  }
  target.dispose();r.dispose();
  return stats;
}

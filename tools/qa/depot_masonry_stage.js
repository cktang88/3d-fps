import * as T from 'three';
import { matchConditions } from '../../src/world/Conditions.js';
import { depotMasonry } from '../../src/world/DepotMasonry.js';
import { worldBox } from '../../src/world/Geo.js';
import { Materials } from '../../src/world/Materials.js';
import { surfaceNoise } from '../../src/world/SurfaceNoise.js';

const w=608, h=304;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const spread=a=>{
  const m=mean(a);
  return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/a.length);
};
function correlation(a,x,y) {
  const m=mean(a);
  let aa=0, bb=0, ab=0;
  for(let j=0;j<h-y;j++) for(let i=0;i<w-x;i++) {
    const u=a[j*w+i]-m, v=a[(j+y)*w+i+x]-m;
    aa+=u*u; bb+=v*v; ab+=u*v;
  }
  return ab/Math.sqrt(aa*bb);
}

async function materials(images) {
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
  // Use the actual preset, sampler transforms and shader hooks. Only the
  // unused sets are stubbed, so no unrelated assets need to be decoded.
  const assets={materialsets:{},texture:async()=>new T.Texture(),
    materialSet(name){this.materialsets[name]=name==='Bricks097'?set:{};}};
  const mats=new Materials(assets);
  await mats.load();
  return {old:mats.get('brick'),wall:depotMasonry(mats)};
}

// Orthographic control of the wall footprint, independent of the camera
// response and temporal filters. Yaw by acos(1/5) to inspect grazing mips.
export async function measure(images) {
  const {old,wall}=await materials(images);
  const r=new T.WebGLRenderer(), scene=new T.Scene();
  const cam=new T.OrthographicCamera(-1,1,1,-1,.1,40);
  const sun=new T.DirectionalLight(0xffffff,1.6);
  sun.position.set(1,1,.35);
  const hemi=new T.HemisphereLight(0xffffff,0xffffff,1.8);
  scene.add(sun,sun.target,hemi);
  const target=new T.WebGLRenderTarget(w,h,{type:T.FloatType});
  r.setRenderTarget(target);
  const pixels=new Float32Array(w*h*4);
  const panels=[];
  function build(edges) {
    for(const p of panels.splice(0)){scene.remove(p);p.geometry.dispose();}
    for(let i=1;i<edges.length;i++){
      const z=(edges[i-1]+edges[i])/2;
      // Same rotated wall decomposition as Level.wall, with the returns
      // of the stairwell opening extended through the test patch.
      const g=worldBox(edges[i]-edges[i-1],12,.3,2,{offset:{x:10,y:4,z}});
      g.rotateY(-Math.PI/2).translate(10,4,z);
      const p=new T.Mesh(g,wall);
      panels.push(p);
      scene.add(p);
    }
  }
  const mode=Materials.unify.uUnifyMode;
  function read(mat,ppm,z=36,rake=1) {
    for(const p of panels)p.material=mat;
    const d=14;
    cam.position.set(10.15+d/rake,4,z+d*Math.sqrt(1-1/rake**2));
    cam.lookAt(10.15,4,z);
    Object.assign(cam,{left:-w/(2*ppm),right:w/(2*ppm),top:h/(2*ppm),bottom:-h/(2*ppm)});
    cam.updateProjectionMatrix();
    r.render(scene,cam);
    r.readRenderTargetPixels(target,0,0,w,h,pixels);
    // Encode scene luma into a display-like range for error reporting.
    return Float32Array.from({length:w*h},(_,k)=>{
      const i=4*k;
      return 255*Math.sqrt(Math.max(0,.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]));
    });
  }
  const compileMs={};
  async function compile(name,mat) {
    for(const p of panels)p.material=mat;
    const start=performance.now();
    await r.compileAsync(scene,cam);
    compileMs[name]=performance.now()-start;
  }
  build([24,48]);
  mode.value=2;
  await compile('original',old);
  const ref=read(old,149);
  await compile('office',wall);
  const mid=read(wall,149), shifted=read(wall,149,36+1/149);
  const repetition=a=>[correlation(a,298,0),correlation(a,0,149)];
  const errors=[];
  for(let y=0;y<h;y++)for(let x=0;x<w-1;x++){
    const i=y*w+x;
    errors.push(Math.abs(mid[i]-shifted[i+1]));
  }
  errors.sort((a,b)=>a-b);
  const far=read(wall,30);
  const rows=Array.from({length:h},(_,y)=>spread(far.subarray(y*w,(y+1)*w)));
  const grazing=read(wall,180,36,5);
  const close=read(wall,1050);
  const near=read(wall,575);
  build([24,35.2,36.8,48]);
  const split=read(wall,575);
  const seamError=mean(near.map((v,i)=>Math.abs(v-split[i])));

  // Reuse one shader as weathering, light direction and colour change.
  scene.fog=new T.FogExp2();
  const settings={timeOfDay:'dusk',weather:'clear'};
  const game={settings,renderer:{scene,renderer:r,setSun(){}}};
  const level={game,mapId:'depot',isDepot:true,sun,sunDir:new T.Vector3(),
    sunDirVisual:new T.Vector3(),sky:{rotation:new T.Euler(),material:{color:new T.Color()}}};
  matchConditions(level,{phi:Math.atan2(.89,-.45)},hemi,null,null,{value:new T.Vector4()})();
  const dusk=[0,1,2].map(k=>{mode.value=k;return mean(read(wall,149));});
  wall.normalMap=wall.roughnessMap=null;
  wall.needsUpdate=true;
  await compile('colourOnly',wall);
  const colourOnly=mean(read(wall,149));
  const data={compileMs,original:repetition(ref),office:repetition(mid),
    close:spread(close),grazing:spread(grazing),far:spread(far),mid:spread(mid),
    rowDeviation:spread(rows),pan99:errors[Math.floor(errors.length*.99)],
    seamError,dusk,colourOnly};
  target.dispose();
  r.dispose();
  return data;
}

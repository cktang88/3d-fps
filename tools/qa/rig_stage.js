// Inspect the actual material after glTF extensions, maps and finish GLSL.
// Render a side view twice. A studio fill and key reveal the appearance.
// A second reading separates pigment, F0, roughness and occlusion at the
// exact same fragments. No game lighting or post-processing is involved.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FP_K,parseFP } from '../../src/game/weapons/FPRig.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';

const parts={p226:'gun_atlas',m1911:'set1',ak47:'AK47BluedReceiverSteel',awm:'lambert3'};
const luma='vec3(.2126,.7152,.0722)';
const diag= /* glsl */`
  if (mode==1) gl_FragColor=vec4(
    dot(diffuseColor.rgb,${luma}),
    dot(material.specularColorBlended,${luma}),
    material.roughness,
    1.
  );
  else if (mode==2) {
    #ifdef USE_AOMAP
      gl_FragColor=vec4(vec3(texture2D(aoMap,vAoMapUv).r),1.);
    #else
      gl_FragColor=vec4(vec3(1.),1.);
    #endif
  }
  else if (mode==3) gl_FragColor=vec4(normal*.5+.5,1.);
  else if (mode==4) gl_FragColor=vec4(
    dot(diffuseColor.rgb,${luma}) * 6.,
    dot(material.specularColorBlended,${luma}) * 6.,
    material.roughness,
    1.
  );
  else gl_FragColor=vec4(outgoingLight,1.);
`;

function readPixels(r,target) {
  const {width:w,height:h}=target;
  const buf=new Float32Array(4*w*h);
  r.readRenderTargetPixels(target,0,0,w,h,buf);
  return buf;
}

function summary(a) {
  const channels=[[],[],[]];
  let count=0,hot=0;
  for(let j=0;j<a.length;j+=4) {
    if(a[j+3]!==1) continue;
    for(let c=0;c<3;c++) channels[c].push(a[j+c]);
    if(a[j+1]>.95) hot++;
    count++;
  }
  const q=channels.map(values=>{
    values.sort((a,b)=>a-b);
    return [.05,.5,.95,.99].map(f=>+values[Math.floor(f*count)]?.toFixed(4));
  });
  return {count,hot:hot/count,q};
}

// In this projection the old repeated machining pattern spans 24
// cycles across 314 pixels on the top cover. Measure pigment modulation
// in the linear render target before display encoding or sharpening.
function stripe(a,w) {
  let amplitude=0;
  for(let y=129;y<149;y++) {
    let re=0,im=0;
    for(let i=0;i<314;i++) {
      const j=4*(w*(380-1-y)+142+i);
      if (a[j+3]!==1) throw Error('Cover probe missed the steel');
      const phase=i*24*2*Math.PI/314;
      re+=a[j]*Math.cos(phase);
      im+=a[j]*Math.sin(phase);
    }
    amplitude+=2*Math.hypot(re,im)/314;
  }
  return amplitude/20;
}

function preview(buf,w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const ctx=canvas.getContext('2d');
  const image=ctx.createImageData(w,h);
  for(let i=0;i<w*h;i++) {
    const from=i*4, to=4*((h-1-Math.floor(i/w))*w+i%w);
    for(let c=0;c<3;c++) {
      const v=buf[from+3]?buf[from+c]:.15;
      image.data[to+c]=255*(v<.0031308 ? 12.92*v : 1.055*v**(1/2.4)-.055);
    }
    image.data[to+3]=255;
  }
  ctx.putImageData(image,0,0);
  return canvas.toDataURL().split(',')[1];
}

export async function examine({sources,maps,pictures=false}) {
  const r=new T.WebGLRenderer({alpha:true}), w=768,h=380;
  const target=new T.WebGLRenderTarget(w,h,{type:T.FloatType});
  r.setRenderTarget(target);
  r.setClearColor(0,0);
  const manager=new T.LoadingManager().setURLModifier(url=>maps[url]??url);
  const loader=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const output={};
  for(const [id,base64] of Object.entries(sources)) {
    const bytes=Uint8Array.from(atob(base64),s=>s.charCodeAt(0));
    const gltf=await loader.parseAsync(bytes.buffer,'');
    const {root,gun}=parseFP(gltf,id);
    const models=new GunModels({maxAniso:4});
    const scene=new T.Scene();
    scene.add(root);
    root.scale.setScalar(1/FP_K);
    models._prepGun(id,gun);
    root.traverse(o=>{if(o.isSkinnedMesh)o.visible=false;});
    const key=new T.DirectionalLight(0xfff1da,3.4);
    key.position.set(-1,.55,.33);
    scene.add(key,new T.HemisphereLight(0xc5e1ff,0xa69987,1.2));
    scene.updateMatrixWorld(true);
    const visible=[], mode={value:0}, materials=new Set();
    const bounds=new T.Box3();
    gun.traverse(o=>{
      if(!o.isMesh) return;
      for(const m of [].concat(o.material)) {
        if(m.name===parts[id]) {
          visible.push(o);
          bounds.expandByObject(o,true);
        }
        if(materials.has(m))continue;
        materials.add(m);
        const previous=m.onBeforeCompile;
        m.onBeforeCompile=(sh,r)=>{
          previous.call(m,sh,r);
          sh.uniforms.mode=mode;
          sh.fragmentShader='uniform int mode;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',diag);
        };
      }
    });
    if(!visible.length) throw Error('Missing material '+parts[id]);
    const centre=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
    const rad=Math.max(size.z,size.y*w/h)*.57;
    const v=rad*h/w;
    const eye=new T.OrthographicCamera(-rad,rad,v,-v,.001,4);
    eye.position.copy(centre).add(new T.Vector3(-1,.36,.29));
    eye.lookAt(centre);
    const shot=n=>{mode.value=n;r.render(scene,eye);return readPixels(r,target);};
    const png=[];
    if(pictures) png.push(preview(shot(0),w,h));
    gun.traverse(o=>{if(o.isMesh&&!visible.includes(o))o.visible=false;});
    const pixels=shot(1), values=summary(pixels);
    if(id==='ak47') values.stripe=stripe(pixels,w);
    if(pictures) for(const n of [4,2,3]) png.push(preview(shot(n),w,h));
    const m=[...materials].find(m=>m.name===parts[id]);
    output[id]={...values,name:m.name,ior:m.ior,gain:m.specularColor?.r,png};
    for(const material of materials) material.dispose();
    gun.traverse(o=>o.geometry?.dispose());
  }
  r.dispose();
  target.dispose();
  return output;
}

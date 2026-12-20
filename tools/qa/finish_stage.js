// Real MeshStandard and MeshPhysical compiles, including glTF's optional
// specular sampler. Read the pigment and roughness just before compositing.
import * as T from 'three';
import { applyGunLook } from '../../src/game/weapons/GunModels.js';
import { finishFor } from '../../src/game/weapons/GunSurface.js';

function swatch(rgb) {
  const t=new T.DataTexture(new Uint8Array([...rgb,255]),1,1);
  t.colorSpace=T.SRGBColorSpace;
  t.needsUpdate=true;
  return t;
}

export function examine() {
  const r=new T.WebGLRenderer(), n=96;
  const scene=new T.Scene(), cam=new T.OrthographicCamera(-.064,.064,.064,-.064,.001,5);
  cam.position.z=.4;
  const target=new T.WebGLRenderTarget(n,n,{type:T.FloatType,depthBuffer:false});
  r.setRenderTarget(target);
  const samples={};
  function inspect(id,name,rgb,roughness,metalness,spec,scale=1) {
    const map=swatch(rgb), opts={map,roughness,metalness};
    const m=spec?new T.MeshPhysicalMaterial({...opts,specularColorMap:swatch(spec)}):new T.MeshStandardMaterial(opts);
    m.onBeforeCompile=sh=>{
      sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',
        'gl_FragColor=vec4(diffuseColor.rgb,roughnessFactor);');
    };
    applyGunLook(m,{micro:.67,...finishFor(id,name)});
    const chip=new T.Mesh(new T.PlaneGeometry(.128/scale,.128/scale),m);
    chip.scale.setScalar(scale);
    scene.add(chip);
    r.render(scene,cam);
    const pixels=new Float32Array(n*n*4);
    r.readRenderTargetPixels(target,0,0,n,n,pixels);
    const median=[0,1,2,3].map(i=>pixels.filter((v,j)=>j%4===i).sort()[n*n/2]);
    samples[name]=median;
    scene.remove(chip);
    chip.geometry.dispose();
    m.specularColorMap?.dispose();map.dispose();m.dispose();
    return pixels;
  }
  inspect('ak47','AK47LaminatedWoodPBR',[17,6,2],.608,0);
  inspect('ak47','AK47BakeliteMagazine',[16,8,4],.647,.05);
  inspect('ak47','AK47BluedReceiverSteel',[14,16,15],.463,.74);
  inspect('m4a1','M_M4A1',[86,87,88],.365,.596);
  inspect('mp5a5','material',[31,31,31],.306,.024);
  inspect('p226','gun_atlas',[0,0,0],.329,0,[52,54,54]);
  const large=inspect('m4a1','scaledA',[89,91,94],.42,.6,null,.5);
  const small=inspect('m4a1','scaledB',[89,91,94],.42,.6,null,.03125);
  const error=Math.max(...large.map((v,i)=>Math.abs(v-small[i])));
  target.dispose();r.dispose();
  return {samples,error};
}

// Browser fixture for camera_gl.mjs. Float measurements before display encoding.
import * as T from 'three';
import { EffectPass } from 'postprocessing';
import { GradeEffect, LensEffect, Renderer, SharpenEffect } from '../../src/render/Renderer.js';
import { cameraProfiles } from '../../src/render/CameraProfiles.js';
import { FsrPass } from '../../src/render/Fsr.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

function testTexture(width,height,value) {
  const data = new Uint16Array(width * height * 4);
  const half = T.DataUtils.toHalfFloat;
  const one = half(1);
  for (let y=0, i=0;y<height;y++) for (let x=0;x<width;x++,i+=4) {
    const v=half(value(x,y));
    data[i]=data[i+1]=data[i+2]=v;
    data[i+3]=one;
  }
  const texture=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return {texture,width,height};
}

// Draw an isolated column through the real first-person gate and lens.
// Odd dimensions put one pixel exactly on the optical axis.
function movingColumn(r,blank,w,h) {
  const camera=new T.PerspectiveCamera(70,w/h,.05,1500);
  const source=testTexture(w,h,x=>x===(w>>1)?1:0);
  const depth=new T.DataTexture(new Float32Array(1),1,1,T.RedFormat,T.FloatType);
  const lens=new LensEffect(blank,blank.texture), pass=new EffectPass(camera,lens);
  const target=new T.WebGLRenderTarget(w,h,{type:T.FloatType,depthBuffer:false});
  pass.initialize(r,false,T.HalfFloatType);
  pass.setSize(w,h);
  pass.setDepthTexture(depth);
  const frame={
    camera,lens,lensOn:true,settings:{},hdrExposure:1,grade:{look:cameraProfiles.action},
    chroma:{offset:new T.Vector2()},damagePulse:0,ads:0,vignette:{},scene:{},
    worldPass:{clearPass:{}},viewPass:{screen:{}},fsrPass:{},gpuTimer:{endFrame(){}},
    renderer:{shadowMap:{},info:{render:{}}},_updateDynRes(){},_updateSun(){},
    composer:{passes:[],render:dt=>pass.render(r,source,target,dt)},
  };
  const row=new Float32Array(w*4);
  const step=({dx=.08,yaw=0,z=1,aim=0,live=true,dt=1/60}={})=>{
    camera.rotateY(yaw);
    camera.translateX(dx);
    depth.image.data[0]=.5*new T.Vector3(0,0,-z).applyMatrix4(camera.projectionMatrix).z+.5;
    depth.needsUpdate=true;
    Renderer.prototype.render.call(frame,dt,0,false,aim,0,live);
    r.readRenderTargetPixels(target,0,h>>1,w,1,row);
    return row[(w>>1)*4];
  };
  const initial=step(), close=step();
  const energy=row.reduce((s,v,i)=>s+(i%4===0?v:0),0);
  camera.near=.018;
  camera.updateProjectionMatrix();
  const shortened=step(), far=step({z:9});
  const off=[initial,step({z:camera.far}),step({dx:0})];
  // A positive yaw opposes travel to the right in this camera basis.
  const against=step({yaw:.005}), withTurn=step({yaw:-.005});
  if(h<720) {
    off.push(step({dx:2}),step({aim:.01}),step({aim:1}),step(),
      step({dt:0}),step(),step({live:false}),step());
    for(const settings of [{reduceMotion:true},{cameraShutter:false}]) {
      frame.settings=settings;
      off.push(step());
      frame.settings={};
      off.push(step());
    }
    frame.grade.look=cameraProfiles.phone;
    off.push(step());
  }
  const offError=Math.max(...off.map(v=>Math.abs(v-1)));
  for(const item of [pass,target,source.texture,depth])item.dispose();
  return {h,close,energy,shortened,far,against,withTurn,offError};
}

export function run(samples) {
  const r=new T.WebGLRenderer({preserveDrawingBuffer:true});
  const cam=new T.PerspectiveCamera(70, 1.5, .01, 100);
  const blank=testTexture(1,1,()=>0);
  const travel=[movingColumn(r,blank,321,181),movingColumn(r,blank,1279,721)];
  const lens=new LensEffect(blank,blank.texture);
  const grade=new GradeEffect(lens.field);
  const lPass=new EffectPass(cam,lens), gPass=new EffectPass(cam,grade);
  const w=960, h=640;
  const target=new T.WebGLRenderTarget(w,h,{type:T.FloatType,depthBuffer:false});
  const sharpen=new SharpenEffect(.8 * cameraProfiles.action.sharpness * .7);
  const sPass=new EffectPass(cam,sharpen);
  for (const pass of [lPass,gPass,sPass]) {
    pass.initialize(r,false,T.HalfFloatType);
    pass.setSize(w,h);
  }
  const line=testTexture(w,h,x=>x===w/2?1:0);
  function row(pass,source) {
    pass.render(r,source,target,1/60);
    const data=new Float32Array(source.width*4);
    r.readRenderTargetPixels(target,0,source.height/2,source.width,1,data);
    return data.filter((_,i)=>i%4===0);
  }
  const sum=a=>a.reduce((u,v)=>u+v,0);
  const count=a=>a.filter(v=>v>1e-4).length;
  lens.shutter.update(cam,1/60,true,false);
  const rest=row(lPass,line);
  cam.rotateY(.02);
  lens.shutter.update(cam,1/60,true,false);
  const turn=row(lPass,line);
  const turnPeaks=[];
  for(const gain of [1,2**.415,2**.83]){
    cam.rotateY(.02);
    lens.shutter.update(cam,1/60,true,false,gain);
    const strip=row(lPass,line);
    turnPeaks.push([Math.max(...strip),sum(strip)]);
  }
  lens.shutter.update(cam,0,true,false);
  const reset=row(lPass,line);
  const shutterExtra=count(turn)-count(rest);
  const energyError=Math.abs(sum(turn)-1);
  const resetError=Math.max(...reset.map((v,i)=>Math.abs(v-rest[i])));
  // A column of light at two image radii should conserve energy and hue.
  const centered=row(sPass,line);
  sharpen.uniforms.get('opticalSpread').value=.11;
  const focused=row(sPass,line);
  const side=testTexture(w,h,x=>x===16?1:0);
  const peripheral=row(sPass,side);
  const spreadError=Math.max(Math.abs(1-centered[w/2]),Math.abs(focused[w/2]-.945),
    Math.abs(sum(focused)-1),Math.abs(sum(peripheral)-1));
  const falloff=focused[w/2]-peripheral[16];

  const width=192, height=120;
  r.setSize(width,height,false);
  target.setSize(width,height);
  for (const pass of [lPass,gPass]) pass.setSize(width,height);
  const split=testTexture(width,height,x=>x<width/2 ? .03125 : .5);
  const gray=testTexture(width,height,()=>1);
  const mid=testTexture(width,height,()=>.125);
  const neutralError=Math.abs(row(gPass,gray)[0]-.88056862);
  const base=row(gPass,split);
  grade.look=cameraProfiles.action;
  const dayShadow=row(gPass,split)[0]/base[0];
  const chart=testTexture(width,height,()=>0);
  for (let i=0;i<width*height;i++) {
    chart.texture.image.data.set(samples[i%width].map(T.DataUtils.toHalfFloat),i*4);
  }
  chart.texture.minFilter=chart.texture.magFilter=T.NearestFilter;
  const cards=[false,true].map(dark=>{
    grade.setNight(dark);
    gPass.render(r,chart,target,1/60);
    const result=new Float32Array(width*4);
    r.readRenderTargetPixels(target,0,height/2,width,1,result);
    return Array.from(result.filter((_,i)=>i%4!==3));
  });
  grade.setNight(true);
  const night=row(gPass,split)[0];
  grade.look=cameraProfiles.mirrorless;
  const nightShadow=night/row(gPass,split)[0];
  grade.setNight(false);

  grade.look=cameraProfiles.phone;
  lens.usePhone=true;
  row(lPass,split);
  const local=row(gPass,split);
  const shadowGain=local[width/4]/base[width/4];
  const highlightGain=local[3*width/4]/base[3*width/4];
  r.toneMappingExposure=2;
  row(lPass,split);
  r.toneMappingExposure=1;
  const fieldDrift=Math.max(...row(gPass,split).map((v,i)=>Math.abs(v-local[i])));

  // Observe a complete world draw separately from the later color response.
  // Copy the one-pixel R16F result into RGBA32F for portable readback in QA.
  const copy=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{gain:lens.field},depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform sampler2D gain; void main(){gl_FragColor=vec4(texture2D(gain,vec2(.5)).r);}',
  }));
  lens.usePhone=false;
  lens.meterCamera=cam;
  const black=testTexture(width,height,()=>0);
  const sample=(input,t,anchor=-3.15,aim=false)=>{
    lens.meterAnchor=anchor; lens.meterTime=t; lens.aiming=aim;
    lens.night=anchor===-4.55;
    row(lPass,input);
    const saved=r.getRenderTarget(), value=new Float32Array(4);
    r.setRenderTarget(target); copy.render(r);
    r.readRenderTargetPixels(target,0,0,1,1,value);
    r.setRenderTarget(saved);
    return value[0];
  };
  const gains=[sample(mid,0),sample(black,1/24),sample(black,1/24),
    sample(gray,2/24,-3.15,true),sample(gray,3/24)];
  cam.position.x+=2;
  gains.push(sample(gray,4/24),sample(black,0),sample(mid,1/24,-4.55));
  // Hold scene luminance after incident metering constant while going
  // from sunset to a room lit by practicals. Both are fresh camera cuts.
  const dusk=testTexture(width,height,()=>1/16);
  const room=testTexture(width,height,()=>1/(16*2**.83));
  gains.push(sample(dusk,2/24,-4.45));
  r.toneMappingExposure=2**.83;
  gains.push(sample(room,0,-4.45),sample(room,1/24,-4.55));
  r.toneMappingExposure=1;
  const invalid=testTexture(width,height,()=>0);
  invalid.texture.image.data.fill(0x7e00);
  gains.push(sample(invalid,0),sample(black,1/24));
  for(const source of [dusk,room,invalid]) source.texture.dispose();
  copy.material.dispose(); copy.dispose();

  const fsr=new FsrPass();
  fsr.setOutputSize(width,height);
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,4);
  camera.position.z=1;
  const card=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color:new T.Color(.125,.125,.125)}));
  scene.add(card);
  fsr.viewmodel={grade,camera,scene,vignette:{offset:.38,darkness:0}};
  let pathError=0;
  for (const look of Object.values(cameraProfiles)) for (const dark of [false,true]) {
    grade.look=look;
    grade.setNight(dark);
    lens.meterCamera=look===cameraProfiles.action ? cam : null;
    lens.usePhone=look===cameraProfiles.phone;
    lens.meterAnchor=dark ? -4.55 : -3.15;
    lens.night=dark;
    row(lPass,look===cameraProfiles.action ? black : split);
    const ref=row(gPass,mid);
    fsr.render(r,mid);
    const gl=r.getContext(), pixel=new Uint8Array(4);
    for (const x of [32,96,160]) {
      gl.readPixels(x,height/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      const expected=new T.Color(ref[x],0,0).convertLinearToSRGB().r;
      pathError=Math.max(pathError,Math.abs(pixel[0]/255-expected));
    }
  }
  for (const o of [lPass,gPass,target,fsr,card.geometry,card.material,line.texture,split.texture,
    sPass,side.texture,chart.texture,mid.texture,gray.texture,black.texture,blank.texture,r]) o.dispose();
  return {neutralError,shutterExtra,turnPeaks,energyError,resetError,travel,shadowGain,highlightGain,gains,
    fieldDrift,dayShadow,nightShadow,pathError,cards,spreadError,falloff};
}

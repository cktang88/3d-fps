import * as T from 'three';
import { SmokeClouds } from '../../src/game/Smoke.js';
import { thrownModel } from '../../src/render/ThrownProps.js';

// Render one full-resolution central pixel per sightline. A tiled float
// target means only one readback. The two ends of a line can see different
// pieces of the atlas, so check the bot decision against both images.
function sightlines(renderer,scene,cloud) {
  const width=64, height=32;
  const target=new T.WebGLRenderTarget(width,height,{type:T.FloatType});
  const eye=new T.PerspectiveCamera(61,641/361,.025,32);
  eye.setViewOffset(641,361,320,180,1,1);
  renderer.setClearColor(0,0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.autoClear=false;
  scene.background=null;
  const blocked=[], a=new T.Vector3(), b=new T.Vector3();
  let index=0;
  const pixel=(from,to)=>{
    eye.position.copy(from);
    eye.lookAt(to);
    eye.far=from.distanceTo(to);
    eye.updateProjectionMatrix();
    target.viewport.set(index%width,Math.floor(index/width),1,1);
    renderer.setRenderTarget(target);
    renderer.render(scene,eye);
    ++index;
  };
  for(const age of [.37,1.28,3.41,9.12]) {
    cloud.clear();
    cloud.add(new T.Vector3(0,.06,0));
    cloud.update(age);
    const {center,radius}=cloud.clouds[0];
    for(let i=0;i<256;i++) {
      const t=i*2.39996, c=Math.cos(t), s=Math.sin(t);
      const r=radius*(.44+.88*(i%31)/30);
      const y=Math.max(.035,center.y+radius*((i*7)%25-10)/15);
      a.set(c*r+10*s,y,s*r-10*c);
      b.set(c*r-9*s,y,s*r+9*c);
      pixel(a,b);
      pixel(b,a);
      blocked.push(cloud.blocks(a,b));
    }
  }
  renderer.autoClear=true;
  const data=new Float32Array(width*height*4);
  renderer.readRenderTargetPixels(target,0,0,width,height,data);
  let opaque=0, missed=0, excess=0, hidden=0, highestMiss=0;
  for(const [i,covered] of blocked.entries()) {
    const alpha=Math.max(data[8*i+3],data[8*i+7]);
    if(alpha>.6) opaque++;
    if(covered) hidden++;
    if(!covered && alpha>.6) missed++;
    if(covered && alpha<.28) excess++;
    if(!covered) highestMiss=Math.max(highestMiss,alpha);
  }
  cloud.clear();
  target.dispose();
  return {n:blocked.length,opaque,missed,excess,hidden,highestMiss};
}

// Compare the same sightline over black and white to isolate extinction
// from brightness. Run the production shader and 3D texture through WebGL2.
export function examine(exportShots=false) {
  const renderer=new T.WebGLRenderer({antialias:false}), width=512, height=320;
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(53,width/height,.025,150);
  camera.position.set(0,1.3,10);
  const sun=new T.DirectionalLight(0xfff2da,2.3);
  sun.position.set(-.54,.81,-.26).normalize();
  const fill=new T.HemisphereLight(0xe5efff,0x888080,.38);
  const level={sun,indoorVolumes:[]};
  scene.add(sun,fill);
  const cloud=new SmokeClouds({renderer:{scene},level});
  const buffer=new T.WebGLRenderTarget(width,height,{type:T.FloatType});
  const snap=(white)=>{
    scene.background=new T.Color().setScalar(white);
    renderer.setRenderTarget(buffer);
    renderer.render(scene,camera);
    const pixels=new Float32Array(width*height*4);
    renderer.readRenderTargetPixels(buffer,0,0,width,height,pixels);
    return pixels;
  };
  const shots={};
  function show(name) {
    if(!exportShots)return;
    renderer.setSize(width,height,false);
    scene.background=new T.Color().setScalar(.025);
    renderer.setRenderTarget(null);
    renderer.render(scene,camera);
    shots[name]=renderer.domElement.toDataURL();
  }
  function sample(name) {
    cloud.clear();
    cloud.add(new T.Vector3(0,.06,0));
    cloud.update(2);
    const black=snap(0), white=snap(1), samples=[];
    let sum=0, square=0, n=0, opacity=0;
    for(let i=0;i<black.length;i+=4) {
      const alpha=1-(white[i]-black[i]);
      opacity+=alpha;
      if(alpha<.995)continue;
      const light=black[i]*.2126+black[i+1]*.7152+black[i+2]*.0722;
      sum+=light;
      square+=light*light;
      n++;
    }
    for(let x=0;x<width;x+=8) {
      const i=4*(x+width*height/2);
      samples.push(1-(white[i]-black[i]));
    }
    const m=sum/n;
    const calls=renderer.info.render.calls;
    show(name);
    return {calls,n,m,sd:Math.sqrt(square/n-m*m),opacity,samples};
  }
  const day=sample('day');
  const reused=cloud.clouds[0].mesh;
  // A turn inside the cloud must not expose the back of the slices.
  const position=camera.position.clone();
  const inside=[];
  camera.position.set(.20,1.35,.10);
  for(const yaw of [0,Math.PI/3,Math.PI,5*Math.PI/3]) {
    camera.rotation.y=yaw;
    const center=4*(width/2+width*height/2);
    const black=snap(0), white=snap(1);
    inside.push(1-(white[center]-black[center]));
  }
  camera.position.copy(position);
  camera.rotation.y=0;
  level.indoorVolumes=[new T.Box3(new T.Vector3(-4,-1,-4),new T.Vector3(4,4,4))];
  const room=sample('room');
  sun.intensity=.005;
  fill.intensity=.032;
  const night=sample('night');
  const pooled=cloud.clouds[0].mesh===reused;
  cloud.clear();
  sun.intensity=2.3;
  fill.intensity=.55;
  level.indoorVolumes=[];
  const comparisons=sightlines(renderer,scene,cloud);
  sun.position.z=.8;
  camera.position.set(0,.028,.18);
  camera.lookAt(0,0,0);
  const loose=thrownModel(), tin=thrownModel(true), held=thrownModel(false,true);
  for(const [i,mesh] of [loose,tin,held].entries()) {
    mesh.position.x=(i-1)*.085;
    mesh.rotateY(.24);
    scene.add(mesh);
  }
  const props=snap(.04);
  show('props');
  let coverage=0;
  for(let i=0;i<props.length;i+=4)if(Math.abs(props[i]-.04)>.008)coverage++;
  return {day,room,night,inside,pooled,coverage,comparisons,shots};
}

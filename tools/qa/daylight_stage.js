// A gray card in a synthetic open field. Match conditions, daylight,
// hemisphere and PMREM are production paths. Separate incident sunlight
// from shade inside the material so a shadow cannot change sky exposure.
import * as T from 'three';
import { matchConditions } from '../../src/world/Conditions.js';
import { Materials } from '../../src/world/Materials.js';
import { daylight } from '../../src/render/Daylight.js';
import { decodeSky, skyKind, skyTexture } from '../../src/render/SkyLibrary.js';

const Y=([r,g,b])=>r*.2126+g*.7152+b*.0722;
const rgb=(array,x)=>Array.from(array.subarray(4*x,4*x+3));

export async function measure({archives,scenarios}) {
  const records={};
  for(const [key,b64] of Object.entries(archives)){
    const buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const raw=new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    records[key]=decodeSky(new Uint8Array(await new Response(raw).arrayBuffer()));
  }
  const r=new T.WebGLRenderer();
  const target=new T.WebGLRenderTarget(8,4,{type:T.FloatType});
  const cam=new T.OrthographicCamera(-.1,.1,.1,-.1,.01,3);
  const grid=new T.Data3DTexture(new Uint8Array([
    255,128,255,128, 0,0,0,0, 128,128,128,0,
  ]),1,3,1);
  grid.needsUpdate=true;
  daylight.uDayGrid.value=grid;
  daylight.uDayExtent.value.set(40,40,40);
  daylight.uDayOrigin.value.set(-20,-20,-20);
  const material=new T.MeshStandardMaterial({color:new T.Color(.18,.18,.18),roughness:1,metalness:0,fog:false});
  const mats=new Materials({});
  mats.applyUnify(material,{grime:0,wet:0,puddle:0,streaks:0,sat:1,contact:0,occ:false});
  const bind=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    bind(shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      if (gl_FragCoord.x<2.) outgoingLight=reflectedLight.directDiffuse;
      else if(gl_FragCoord.x<4.) outgoingLight=reflectedLight.indirectDiffuse;
      else if(gl_FragCoord.x<6.) outgoingLight=material.diffuseContribution;
      #include <opaque_fragment>`);
  };
  const card=new T.Mesh(new T.PlaneGeometry(.5,.5),material);
  const scene=new T.Scene();
  scene.fog=new T.FogExp2();
  const sun=new T.DirectionalLight(0xffffff,4);
  const hemi=new T.HemisphereLight(0x8fa2bd,0x4a3a2c,.18);
  scene.add(card,sun,sun.target,hemi);
  const settings={};
  const game={settings,renderer:{scene,renderer:r,setSun(){},gpuInfo:{software:true}}};
  const level={game,sun,sunDir:new T.Vector3(),sunDirVisual:new T.Vector3(),
    sky:{rotation:new T.Euler(),material:{color:new T.Color()}}};
  function sample(normal){
    const pixels=new Float32Array(8*4*4);
    card.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),normal);
    cam.position.copy(normal);
    cam.quaternion.copy(card.quaternion);
    r.setRenderTarget(target);
    r.render(scene,cam);
    r.readRenderTargetPixels(target,0,0,8,4,pixels);
    const sun=rgb(pixels,0),sky=rgb(pixels,2),albedo=rgb(pixels,4),lit=rgb(pixels,6);
    const full=sky.map((v,c)=>v+sun[c]);
    return {sun,sky,albedo,lit,full};
  }
  let map;
  const result=[];
  for(const [id,timeOfDay,weather] of scenarios){
    const kind=skyKind(id,timeOfDay,weather);
    if (map!==id) {
      level.skyHdr?.dispose();
      level.skyHdr=skyTexture(records[kind],id);
      level.skyLibrary={records,hdr:level.skyHdr,kind:null};
      map=id;
    }
    level.mapId=id;
    level.isDepot=id==='depot';
    hemi.color.setHex(0x8fa2bd);hemi.groundColor.setHex(0x4a3a2c);
    Object.assign(settings,{timeOfDay,weather});
    r.setRenderTarget(null);
    matchConditions(level,records[kind],hemi,null,null,{value:new T.Vector4()})();
    const dir=level.sunDir.clone();
    const toward=dir.clone().setY(0).normalize();
    const up=sample(new T.Vector3(0,1,0));
    const front=sample(toward), back=sample(toward.negate());
    const ratio=Y(up.full)/Y(up.sky);
    result.push({id,timeOfDay,weather,kind,ratio,stops:Math.log2(ratio),
      toward:Y(front.full)/Y(up.full),away:Y(back.full)/Y(up.full),
      relative:up.sky.map((v,c)=>v/up.full[c]*ratio),
      energy:sun.intensity,sine:dir.y,sun:sun.color.toArray(),
      fill:daylight.uDaySky.value.toArray(),up,front,back});
  }
  level.skyHdr.dispose();
  level.filteredSky.dispose();
  for(const item of [target,card.geometry,material,grid,r]) item.dispose();
  return result;
}

import * as T from 'three';
import { chippedWindow, edgeGlass, edgeStrip, looseChip } from '../../src/world/GlazingEdge.js';

// A strip with constant widths of 200 mm (flat face) and 4 mm (cut).
// Compare raw transmission over black and white. Hold lighting fixed so
// the difference measures the background, independently of reflections.
export function examine() {
  const renderer=new T.WebGLRenderer();
  const target=new T.WebGLRenderTarget(512,128,{type:T.FloatType});
  renderer.setRenderTarget(target);
  const scene=new T.Scene(), cam=new T.OrthographicCamera(-.32,.32,.25,-.25,.01,10);
  scene.add(new T.HemisphereLight(0xffffff,0xeeeeee,.8));
  const g=edgeStrip(1);
  const band=new T.InstancedMesh(g,edgeGlass(true),1);
  band.frustumCulled=false;
  const matrix=new T.Matrix4();
  matrix.makeBasis(new T.Vector3(1,0,0),new T.Vector3(.5,.5,0),new T.Vector3(0,0,.004));
  band.setMatrixAt(0,matrix.setPosition(-.5,-.1,0));
  g.attributes.inset.setXY(0,.4,.4);
  scene.add(band);
  function transmission(angle) {
    cam.position.set(0,Math.sin(angle)*3,Math.cos(angle)*3);
    cam.lookAt(0,0,0);
    const n=target.width*target.height*4;
    const planes=[0,1].map(value=>{
      renderer.setClearColor(new T.Color(value,value,value));
      renderer.render(scene,cam);
      const data=new Float32Array(n);
      renderer.readRenderTargetPixels(target,0,0,target.width,target.height,data);
      return data;
    });
    const at=(x,y)=>planes[1][4*(y*target.width+x)]-planes[0][4*(y*target.width+x)];
    const center=at(256,64), outside=at(256,108);
    let darkest=1, area=0;
    for (let y=0;y<target.height;y++) for (let x=0;x<target.width;x++) {
      const a=at(x,y);
      darkest=Math.min(darkest,a);
      if(a<.99) area++;
    }
    return {center,outside,darkest,area,calls:renderer.info.render.calls};
  }
  const face=transmission(0);
  const angle=transmission(1.35);
  scene.remove(band);
  let seed=321;
  const buff=chippedWindow({x:0,z:0},new T.Vector3(1,0,0),new T.Vector3(0,0,1),.56,.42,0,false,
    ()=>((seed=seed*16807%2147483647)/2147483647));
  const chipped=new T.Mesh(buff,edgeGlass(false));
  scene.add(chipped);
  const fixed=transmission(0);
  scene.remove(chipped);
  const chip=looseChip(1);
  chip.attributes.split.setXYZW(0,.21,-.22,-.39,.01);
  const piece=new T.InstancedMesh(chip,edgeGlass(false,true),1);
  piece.setMatrixAt(0,matrix.makeScale(.38,.33,.004));
  scene.add(piece);
  const falling=transmission(0), fallingSide=transmission(1.35);
  for(const resource of [target,g,band.material,band,buff,chipped.material,chip,piece.material,piece,renderer]) resource.dispose();
  return {face,angle,fixed,falling,fallingSide};
}

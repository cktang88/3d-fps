import * as T from 'three';
import { fixtureGlass, fixtureUV } from '../../src/world/FixtureGlass.js';

// Read scene-linear radiance, before bloom, tone mapping and the shutter.
// Include both geometry types in separate draws through the shared program.
export function readFixtures() {
  const renderer=new T.WebGLRenderer();
  const n=193;
  const target=new T.WebGLRenderTarget(n,n,{type:T.FloatType});
  const camera=new T.OrthographicCamera(-.5,.5,.5,-.5,.05,20);
  camera.position.set(0,0,3);
  const scene=new T.Scene();
  renderer.setRenderTarget(target);
  const data=new Float32Array(n*n*4);
  function sample(round,cool) {
    const g=round ? new T.CylinderGeometry(.5,.5,1,64) : new T.BoxGeometry(1,1,.01);
    fixtureUV(g);
    const material=fixtureGlass(cool);
    const mesh=new T.Mesh(g,material);
    scene.add(mesh);
    renderer.render(scene,camera);
    renderer.readRenderTargetPixels(target,0,0,n,n,data);
    const at=(x,y)=>[0,1,2].map(c=>data[(n*(96+y)+96+x)*4+c]);
    const values={centre:at(0,0),flank:round?at(65,0):at(0,53),rim:at(93,93)};
    const y=[.2126,.7152,.0722];
    let bright=0, high=0,covered=0;
    for(let i=0;i<data.length;i+=4) {
      const lum=y[0]*data[i]+y[1]*data[i+1]+y[2]*data[i+2];
      if(lum>0)covered++;
      if(lum>1.25)bright++;
      if(lum>1.60)high++;
    }
    scene.remove(mesh);
    g.dispose();material.dispose();
    return {...values,bright:bright/covered,high:high/covered,covered};
  }
  const readings=[sample(false,false),sample(true,false),sample(false,true),sample(true,true)];
  target.dispose();renderer.dispose();
  return readings;
}

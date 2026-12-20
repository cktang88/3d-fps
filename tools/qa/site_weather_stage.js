// Render a matched stretch of wall or paving under several roof heights.
// Use the production noise, rain and reflection height-field inputs.
import * as T from 'three';
import { Materials } from '../../src/world/Materials.js';
import { surfaceNoise } from '../../src/world/SurfaceNoise.js';

export function survey() {
  const renderer=new T.WebGLRenderer();
  const w=512,h=96, target=new T.WebGLRenderTarget(w,h,{type:T.FloatType,depthBuffer:false});
  renderer.setRenderTarget(target);
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,2);
  cam.position.z=1;
  const mats=new Materials({}), noise=Materials.unify.uNoise.value=new T.DataTexture(surfaceNoise(),512,512);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=noise.needsUpdate=true;
  const field=new T.DataTexture(new Float32Array(4),1,1,T.RGBAFormat,T.FloatType);
  const material=new T.MeshStandardMaterial({color:0xacab9e,roughness:.71});
  mats.applyUnify(material,{site:true,grime:.52,wet:1,puddle:1,streaks:1,contact:1});
  const compile=material.onBeforeCompile;
  const floor={value:0};
  material.onBeforeCompile=(shader,r)=>{
    compile.call(material,shader,r);
    Object.assign(shader.uniforms,{uOccTex:{value:field},uOccOn:{value:1},
      uOccBox:{value:new T.Vector4(-50,-50,.01,.01)}, uWet:{value:1},uRain:{value:1},testGrade:floor});
    shader.fragmentShader='uniform float testGrade;\n'+shader.fragmentShader
      .replace('vec3 P = vUWP; vec3 N = normalize(vUWN);',`
        vec3 N=testGrade < 0. ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
        vec3 P=vec3(gl_FragCoord.x*.05,gl_FragCoord.y*.0125,1.);
        if(testGrade>=0.)P.yz=vec2(testGrade,gl_FragCoord.y*.04);`)
      .replace('float porous =','gl_FragColor=vec4(contact,wet,skirt,rainReach);return; float porous =');
  };
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  scene.add(quad);
  const pixels=new Float32Array(w*h*4);
  const sample=(grade,data)=>{
    floor.value=grade;
    field.image.data.set(data);
    field.needsUpdate=true;
    renderer.render(scene,cam);
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
    const total=[0,0,0,0],columns=new Float64Array(w);
    for(let i=0;i<pixels.length;i++){
      total[i%4]+=pixels[i]/(w*h);
      if(i%4===0)columns[i/4%w]+=pixels[i]*.0125;
    }
    return [...total,Math.min(...columns),Math.max(...columns)];
  };
  const open=[0,0,0,0], canopy=[0,3,3.3,1];
  const values={wall:sample(-1,open),protected:sample(-1,canopy),
    street:sample(0,open),kerb:sample(0,[.8,0,0,0]),under:sample(0,canopy),deck:sample(3.32,canopy)};
  field.dispose();noise.dispose();quad.geometry.dispose();material.dispose();target.dispose();renderer.dispose();
  return values;
}

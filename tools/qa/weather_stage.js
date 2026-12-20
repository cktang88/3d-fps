import * as T from 'three';
import { Materials } from '../../src/world/Materials.js';
import { surfaceNoise } from '../../src/world/SurfaceNoise.js';

// Use a fully occluded height field and a fixed glossy finish. Interpolate
// a quarter turn across a plane and vary the normal length between rows.
// Curved meshes also have short interpolated normals between vertices.
function reflectedStep(renderer,target,scene,cam,mats) {
  const field=new T.DataTexture(new Float32Array([100,0,0,0]),1,1,T.RGBAFormat,T.FloatType);
  field.needsUpdate=true;
  const m=new T.MeshStandardMaterial({metalness:.74,roughness:.25});
  mats.applyUnify(m,'prop');
  const compile=m.onBeforeCompile;
  m.onBeforeCompile=(shader,r)=>{
    compile.call(m,shader,r);
    Object.assign(shader.uniforms,{
      uOccOn:{value:1},uOccSteps:{value:8},uOccTex:{value:field},uOccCell:{value:.25},
      uOccBox:{value:new T.Vector4(-50,-50,.01,.01)},
    });
    shader.vertexShader=shader.vertexShader.replace('#include <fog_vertex>',`
      vUWN = vec3(0.,uv.x,1.-uv.x) * mix(.65,1.,uv.y);
      #include <fog_vertex>`);
    shader.fragmentShader=shader.fragmentShader
      .replace('if (uOccOn >', 'material.roughness=.25; if (uOccOn >')
      .replace('if (occ > 0.0)', 'gl_FragColor=vec4(vec3(occ),1.); return; if (occ > 0.0)')
      .replace('#include <opaque_fragment>','gl_FragColor=vec4(0.,0.,0.,1.);');
  };
  m.customProgramCacheKey=()=> 'reflection-ramp';
  Materials.unify.uUnifyMode.value=0;
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),m);
  scene.add(quad);
  renderer.render(scene,cam);
  const {width,height}=target;
  const pixels=new Float32Array(width*height*4);
  renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
  let maxStep=0,worst=0;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=(x+width*y)*4, u=(x+.5)/width, v=(y+.5)/height;
    // PlaneGeometry splits SW to NE. Interpolate the four vertex
    // normals with the same barycentric weights as the GPU.
    const ny=.65*u+.35*Math.min(u,v), nz=.65+.35*v-ny;
    const up=ny/Math.hypot(ny,nz);
    const goal=T.MathUtils.smoothstep(up,.55,.84);
    worst=Math.max(worst,Math.abs(goal-pixels[i]));
    if(x) maxStep=Math.max(maxStep,Math.abs(pixels[i]-pixels[i-4]));
  }
  scene.remove(quad);
  m.dispose();
  quad.geometry.dispose();
  field.dispose();
  return {mode:'reflection',maxStep,worst};
}

// Sample the actual material with a fixed point and continuously turning
// normals, isolating the projection itself from parallax or lighting.
// Compare the lower left sample of each derivative quad. Vary the other
// samples to cover a range of distances without moving that one point.
export async function examine(data) {
  const renderer=new T.WebGLRenderer();
  const target=new T.WebGLRenderTarget(1024,128,{type:T.FloatType,depthBuffer:false});
  renderer.setRenderTarget(target);
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,2);
  cam.position.z=1;
  const mats=new Materials({});
  mats.wear=await new T.TextureLoader().loadAsync('data:image/webp;base64,'+data);
  const noise=Materials.unify.uNoise.value=new T.DataTexture(surfaceNoise(),512,512);
  for(const map of [mats.wear,noise]) {
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=map.needsUpdate=true;
  }
  const coverage=[];
  for(const mode of [0,1,'planes']) {
    const m=new T.MeshStandardMaterial({color:0x756e67,roughness:.46,metalness:.63});
    mats.applyUnify(m,{grime:.38,streaks:.9,contact:.75,wear:true});
    Materials.unify.uWet.value=.59;
    const planes=mode==='planes';
    Materials.unify.uUnifyMode.value=planes ? 0 : mode;
    const compile=m.onBeforeCompile;
    m.onBeforeCompile=(shader,r)=>{
      compile.call(m,shader,r);
      shader.fragmentShader=shader.fragmentShader
        .replace('vec3 P = vUWP; vec3 N = normalize(vUWN);',planes ? `
          vec3 P=vec3(gl_FragCoord.x*.003,mod(gl_FragCoord.y,64.)*.004,
            step(64.,gl_FragCoord.y)*2.44);
          vec3 N=vec3(0.,0.,1.);
        ` : `
          float j=floor(gl_FragCoord.y*.5);
          float a=(floor(gl_FragCoord.x*.5)+.5)*.00306796158;
          vec3 P=vec3(3.845+mod(j,9.)*.294, .55+mod(j,7.)*.147, 25.43-j*.37);
          vec3 N = vec3(0.,sin(a),cos(a));
          if(mod(j,4.)==1.) N=N.zyx;
          if(mod(j,4.)==2.) N=N.yxz;
          if(mod(j,4.)==3.) N=normalize(vec3(sin(a),.63,cos(a)));
          P.xy+=mod(floor(gl_FragCoord.xy),2.)*vec2(.027,.004)*floor(j/16.);
        `)
        .replace('#include <opaque_fragment>','gl_FragColor=vec4(diffuseColor.rgb,roughnessFactor);');
      if(planes) shader.fragmentShader=shader.fragmentShader
        .replace('float useBand =','gl_FragColor=vec4(marks,1.); return; float useBand =');
    };
    m.customProgramCacheKey=()=>String(mode);
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),m);
    scene.add(quad);
    renderer.render(scene,cam);
    const buffer=new Float32Array(1024*128*4);
    renderer.readRenderTargetPixels(target,0,0,1024,128,buffer);
    let max=0,errors=0,spread=0;
    for(let y=0;y<128;y+=2) {
      const first=y*1024*4;
      for(let x=2;x<1024;x+=2)for(let c=0;c<4;c++) {
        const i=first+x*4+c;
        const diff=Math.abs(buffer[i]-buffer[i-8]);
        max=Math.max(max,diff);
        if(diff>.004)errors++;
        spread=Math.max(spread,Math.abs(buffer[i]-buffer[first+c]));
      }
    }
    if(planes){
      const count=buffer.length/2;
      const corr=[];
      for(let c=0;c<3;c++){
        let a=0,b=0,aa=0,bb=0,ab=0;
        for(let i=c;i<count;i+=4){
          const x=buffer[i],y=buffer[i+count];
          a+=x; b+=y; aa+=x*x; bb+=y*y; ab+=x*y;
        }
        const n=count/4;
        corr.push((n*ab-a*b)/Math.sqrt((n*aa-a*a)*(n*bb-b*b)));
      }
      coverage.push({mode,corr});
    }else{
      coverage.push({mode,max,errors,spread});
    }
    scene.remove(quad);
    quad.geometry.dispose();
    m.dispose();
  }
  coverage.push(reflectedStep(renderer,target,scene,cam,mats));
  renderer.dispose();
  target.dispose();
  return coverage;
}

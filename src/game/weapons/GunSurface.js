import * as THREE from 'three';

// Scene-linear gains from the area samples in tools/lighting/weapon_surfaces.mjs.
// The AK and the specular-colour P226 were authored in different ranges.
// Apply compensation before the luminance shoulder. Keep this on the shared
// material so equipping one model never recolours another player's clone.
export function finishFor(id, name) {
  const n = name.toLowerCase();
  if (n.includes('wood')) return {
    wear:0, sat:.98, rmin:.4, keepDiffuse:.88, keepSpec:.55, roughBias:-.042,
    tint:n.startsWith('ak47') ? [35,30,26] : [1.25,.92,.66],
  };
  if (n.includes('bakelite')) return {
    tint:[33,17,10], sat:1, wear:.035, keepDiffuse:.84, rmin:.39, roughBias:-.073,
  };
  if (n.startsWith('ak47') && n.includes('steel')) {
    if (n.includes('bolt')) return { tint:[25,25,25], wear:.38, rmin:.34, metalLimit:.81 };
    if (n.includes('blued')) return { tint:[8.7,8.9,9.6], wear:.31, rmin:.39, metalLimit:.66 };
    return { tint:[10.5,10.2,10.2], wear:.22, rmin:.45, roughBias:.055 };
  }
  if (id==='m4a1') return { tint:[.398,.42,.44], roughBias:.081, rmin:.395, wear:.22 };
  if (id==='p226' && n==='gun_atlas') return {
    // This atlas carries most of the slide's variation in the reflection
    // channel. Keep the sparse paint marks in its diffuse texture.
    reflectedBase:.39, dark:.008, roughBias:.136, rmin:.412, wear:.18,
  };
  if (id==='mp5a5') return { tint:[1.4,1.44,1.5], roughBias:.11, rmin:.38, wear:.19 };
  if (id==='awm') return { tint:[1.4,1.44,1.45], rmin:.42, wear:.12 };
  if (id==='scarl' && n==='set_4') return { tint:[1.6,1.6,1.62], rmin:.4, wear:.1 };
  if (id==='m1911') return { rmin:.29, roughBias:.055, wear:.12, metalLimit:.76 };
  if (id==='shotgun') return { rmin:.36, roughBias:.045, wear:.26 };
  return { rmin:.32, wear:.22 };
}

// One 128 mm tile. Independent channels keep handling sheen, drawn grain,
// coating tooth and occasional scuffs from outlining the same noise blobs.
// Interpolate across wrap boundaries. Mips reduce all four when distant.
let finish;
export function finishTexture() {
  if (finish) return finish;
  const n=256, rgba=new Uint8Array(n*n*4);
  let seed=68365;
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const grid=new Float32Array(n*n);
  for(let i=0;i<grid.length;i++) grid[i]=random();
  const at=(x,y)=>grid[(x&255)+((y&255)<<8)];
  const noise=(x,y,step,ox,oy)=>{
    const i=x-x%step,j=y-y%step;
    let u=(x-i)/step,v=(y-j)/step;
    u=u*u*(3-2*u);v=v*v*(3-2*v);
    const a=i+ox,b=j+oy;
    return (1-v)*((1-u)*at(a,b)+u*at(a+step,b))+
      v*((1-u)*at(a,b+step)+u*at(a+step,b+step));
  };
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const i=(y*n+x)*4;
    rgba[i]=Math.round(255*(.6*noise(x,y,32,21,3)+.4*noise(x,y,8,6,1)));
    rgba[i+1]=Math.round(255*(.6*noise(x,y*8,16,71,39)+.4*noise(x,y*8,8,97,6)));
    rgba[i+2]=Math.round(255*at(x,y));
  }
  for(let k=0;k<135;k++) {
    const a=random()*Math.PI,x=n*random(),y=n*random(), l=4+random()**3*29;
    const dx=Math.cos(a),dy=Math.sin(a);
    for(let t=0;t<l;t+=.55) {
      const i=((Math.round(x+t*dx)&255)+((Math.round(y+t*dy)&255)<<8))*4+3;
      rgba[i]=Math.max(rgba[i],Math.round(235*Math.sin(Math.PI*t/l)**.6));
    }
  }
  finish=new THREE.DataTexture(rgba,n,n);
  finish.wrapS=finish.wrapT=THREE.RepeatWrapping;
  finish.minFilter=THREE.LinearMipmapLinearFilter;
  finish.magFilter=THREE.LinearFilter;
  finish.generateMipmaps=true;
  finish.needsUpdate=true;
  return finish;
}

// The source GLBs quantize every part in its own box. In model space that
// makes a pin and a whole panel about the same width. Scale out each
// axis separately and keep the texture attached to the part as it moves.
export const surfacePosition = /* glsl */`
  vObjPos = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vObjN = normal;
`;
export const surfaceCommon = /* glsl */`
  uniform sampler2D gunGrime;
  uniform vec4 gunLook;
  uniform float gunMicro;
  uniform vec2 gunKeep;
  uniform vec3 gunTint;
  uniform vec4 gunFinish;
  varying vec3 vObjPos;
  varying vec3 vObjN;
  vec4 surfaceMarks(vec3 p,vec3 n) {
    vec3 w = n*n;
    w /= max(1e-6,w.x+w.y+w.z);
    p *= 1.0/.128;
    return texture2D(gunGrime,p.zy)*w.x + texture2D(gunGrime,p.zx)*w.y + texture2D(gunGrime,p.xy)*w.z;
  }
`;
export const surfacePigment = /* glsl */`
  vec4 marks=surfaceMarks(vObjPos,vObjN);
  vec3 variation=(marks.rgb-.5)*gunMicro;
  // Signed change in the surface normal per metre. Flat and recessed
  // surfaces should not get bright scuffed patches just because of noise.
  vec3 dx=dFdx(vObjPos), dy=dFdy(vObjPos);
  float bend=(dot(dx,dFdx(vObjN))+dot(dy,dFdy(vObjN))) / max(1e-11,dot(dx,dx)+dot(dy,dy));
  float edge=smoothstep(85.,500.,bend);
  float wearMask=gunLook.x*(edge*smoothstep(.24,.72,marks.r)+.42*marks.a);
  {
    vec3 body=diffuseColor.rgb*gunTint;
    #ifdef USE_SPECULAR_COLORMAP
      body+=texture2D(specularColorMap,vSpecularColorMapUv).rgb*gunFinish.z;
    #endif
    float l=dot(body,vec3(.2126,.7152,.0722));
    body=mix(vec3(l),body,gunLook.y);
    // A small neutral pedestal recedes continuously. A per-channel
    // minimum turns all three channels of dark wood the same grey.
    body+=gunFinish.w*(1.-smoothstep(0.,.035,l));
    body*=min(1.,gunLook.w/max(l,1e-4));
    diffuseColor.rgb=max(body,vec3(0.))*(1.+dot(variation,vec3(.085,.067,.048)));
  }
`;
export const surfaceRoughness = /* glsl */`
  roughnessFactor=clamp(roughnessFactor+gunFinish.x+dot(variation,vec3(.13,.105,.079))
    -.09*wearMask,gunLook.z,1.);
`;
export const surfaceMetal = /* glsl */`
  float metalWear=wearMask*smoothstep(.21,.62,metalnessFactor);
  metalnessFactor=clamp(min(metalnessFactor,gunFinish.y)+metalWear*.55,0.,1.);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.398,.41),metalWear*.7);
`;

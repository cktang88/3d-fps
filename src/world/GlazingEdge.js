import * as T from 'three';

// A ring of clear strips, each between a section of the frame and its
// fractured lip. Move points towards the centre by different distances.
// Keeping their radial order prevents folds even at a corner. Cutting the
// profile to zero for a stretch leaves a section of bare putty.
export function brokenProfile(hu, hv, strength, random, emit, hit) {
  const sides = [];
  const reach = Math.min(.22, Math.min(hu,hv)*.44) * strength;
  // Depot also uses this sequence for its already-broken windows. Keep its
  // number of random draws per span stable so nearby props stay in place.
  for (let i=0; i<4; i++) {
    const knots=[];
    let t=0;
    while (t<.95) {
      const b=Math.min(1, t+.15+.30*random());
      if (random()<.70) {
        const h=.08+.92*random()**2;
        const a=random(), k=random(), span=b-t;
        knots.push([t+span*.10,h*(.11+.38*k)],
          [t+span*(.23+.25*a),h*(.55+.45*k)],
          [t+span*(.53+.18*k),h*(1-.6*k)],
          [t+span*(.79+.14*a),h*(.08+.55*a)]);
      } else {
        knots.push([t+(b-t)*.2,0],[t+(b-t)*.8,0]);
      }
      t=b;
    }
    sides.push(knots);
  }
  const corners=[[-hu,-hv],[hu,-hv],[hu,hv],[-hu,hv]];
  let prev;
  function point(x,y,h,side) {
    // Shorten lips near the impact. An opening remains clear even when
    // a large plate has been divided into narrow cells.
    const d=hit ? .08+.92*T.MathUtils.smoothstep(Math.hypot(x-hit.x,y-hit.y),.04,.36) : 1;
    const k=Math.min(.42,h*reach*d/Math.hypot(x,y));
    if (prev && (prev.k || k)) emit(prev.x,prev.y,x,y,prev.k,k,prev.side);
    prev={x,y,k,side};
  }
  for (let i=0; i<=4; i++) {
    const [x,y]=corners[i%4], [x1,y1]=corners[(i+1)%4];
    const a=sides[(i+3)%4].at(-1)[1], b=sides[i%4][0][1];
    point(x,y,Math.min(1.3,1.44*(a+b)),i);
    if (i===4) break;
    for (const [t,h] of sides[i]) point(x+(x1-x)*t, y+(y1-y)*t,h,i);
  }
}

// One instanced quad along the face and one at right angles on the
// exposed cut. The matrix basis is (end − start, centre − start, normal
// times thickness). Only two extra values per strip describe the fracture.
export function edgeStrip(count) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, 1,0,0, 1,1,0, 0,1,0,  0,1,-.5, 1,1,-.5, 1,1,.5, 0,1,.5,
  ],3));
  g.setAttribute('normal',new T.Float32BufferAttribute([
    0,0,1, 0,0,1, 0,0,1, 0,0,1,  0,1,0, 0,1,0, 0,1,0, 0,1,0,
  ],3));
  g.setAttribute('uv',new T.Float32BufferAttribute([0,0,0,0,0,0,0,0, 1,0,1,0,1,0,1,0],2));
  g.setAttribute('inset',new T.InstancedBufferAttribute(new Float32Array(count*2),2).setUsage(T.DynamicDrawUsage));
  g.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);
  return g;
}

// The small number of pre-broken Depot windows can join a single static
// batch. Use the same profile as the dynamic strips without an instance.
export function chippedWindow(c,u,n,w,h,ym,vaultable,random) {
  const positions=[], uv=[];
  function vertex(x,y,z,k,edge) {
    positions.push(c.x+u.x*x*(1-k)+n.x*z, ym+y*(1-k), c.z+u.z*x*(1-k)+n.z*z);
    uv.push(edge,0);
  }
  brokenProfile(w/2,h/2,vaultable ? .25 : 1,random,(x,y,X,Y,a,b)=>{
    if (b) {
      vertex(x,y,0,0,0); vertex(X,Y,0,0,0); vertex(X,Y,0,b,0);
    }
    if (a) {
      vertex(x,y,0,0,0); vertex(X,Y,0,b,0); vertex(x,y,0,a,0);
    }
    const t=.002;
    vertex(x,y,-t,a,1); vertex(X,Y,-t,b,1); vertex(X,Y,t,b,1);
    vertex(x,y,-t,a,1); vertex(X,Y,t,b,1); vertex(x,y,t,a,1);
  });
  if (!positions.length) return null;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  return g;
}

// A single surface across the middle of the sheet and four narrow cut
// edges. Each extreme slides along a different side of the bounding box.
// Connecting them cyclically gives a convex chip for any four offsets.
export function looseChip(count) {
  const g=new T.BufferGeometry(), pos=[], uv=[], index=[];
  const corners=[[0,-.5],[.5,0],[0,.5],[-.5,0]];
  function point(i,z=0) {
    pos.push(...corners[i],z);
    uv.push(z ? 1 : 0,0);
  }
  for(let i=0;i<4;i++) point(i);
  index.push(0,1,2,0,2,3);
  for(let i=0;i<4;i++) {
    const k=pos.length/3, next=(i+1)%4;
    point(i,-.5); point(next,-.5); point(next,.5); point(i,.5);
    index.push(k,k+1,k+2,k,k+2,k+3);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('split',new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function edgeGlass(moving, loose=false) {
  const mat=new T.MeshStandardMaterial({
    name:'fracturedLip',color:new T.Color(.083,.106,.112),opacity:.089,
    roughness:.078,metalness:0,transparent:true,depthWrite:false,side:T.DoubleSide,flatShading:true,
  });
  mat.forceSinglePass=true;
  mat.userData.glass=false; // a remnant is neither a new target nor a collider
  mat.userData.glassSpec=true;
  mat.customProgramCacheKey=()=>loose?'glass-edge-loose':moving?'glass-edge-instanced':'glass-edge-static';
  mat.onBeforeCompile=shader=>{
    const attr=loose?'attribute vec4 split;\n':moving?'attribute vec2 inset;\n':'';
    shader.vertexShader=attr+'varying float vChip;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      vChip=uv.x;
      ${loose?`
        transformed.x+=position.y<0. ? split.x : (position.y>0. ? split.z : 0.);
        transformed.y+=position.x>0. ? split.y : (position.x<0. ? split.w : 0.);`:moving?`
        float cut=position.y*mix(inset.x,inset.y,position.x);
        transformed.xy=vec2(position.x*(1.-cut),cut);`:''}`);
    shader.fragmentShader='varying float vChip;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
        // Clear soda-lime sheet loses about 8% at normal incidence.
        // Edge-on, grazing reflections gradually occlude the room.
        float glance=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),5.);
        diffuseColor.a=mix(mix(diffuseColor.a,.97,glance),.69,vChip);
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.66,2.14,1.88),vChip);
        roughnessFactor=mix(roughnessFactor,.24,vChip);`)
      .replace('#include <opaque_fragment>',`outgoingLight+=totalSpecular*(1./diffuseColor.a-1.);
        #include <opaque_fragment>`);
  };
  return mat;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { solidParts } from './OrchardCollision.js';

// Reserve two repeats of Wood092 for planed oak in the existing timber
// batch. Offset a whole plank by an integer in U. This preserves its
// grain and derivatives, even where the plank spans a texture seam.
const staveTile=32, headTile=40;

export function cooperedOak(material) {
  const compile=material.onBeforeCompile, cache=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>cache()+'|cooperedOak';
  material.onBeforeCompile=(shader,renderer)=>{
    // The shared scan tints diffuse before the vertex colours. Reduce
    // that variation and the matching relief, keeping the darker board
    // edges, weather and contact shadows. Heads have a finer finish.
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>', `$&
        #ifdef USE_MAP
          float planing = .46 * (1. - step(2.,abs(vMapUv.x-${staveTile}.)))
                        + .69 * (1. - step(2.,abs(vMapUv.x-${headTile}.)));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse, planing);
        #endif`)
      .replace('#include <normal_fragment_maps>', `$&
        #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
          normal = normalize(mix(normal,nonPerturbedNormal,planing));
        #endif`);
    compile.call(material,shader,renderer);
  };
}

// Butt-jointed oak boards cut to the croze. Each has its own grain
// direction in the log and one slight bevel along either edge. The cut
// faces touch, with no thin floating lines to break up at grazing angles.
export function oakHead(radius,phase,count) {
  const pos=[], rgb=[], uv=[], idx=[];
  const gap=.0028/radius;
  const cut=i=>i===0?-1:i===count?1:(2*i+.24*Math.sin(i*7.63+phase))/count-1;
  for(let i=0;i<count;i++) {
    const lo=cut(i), hi=cut(i+1), a=phase+9.18*i;
    const tone=.968+.125*Math.sin(a*5), drift=.055*Math.sin(a*13);
    const steps=(i===0 || i===count-1)?7:4;
    // Subdivide in angle at the two curved edges, keeping the seam
    // positions identical on both boards even if the widths differ.
    const left=Math.asin(i?lo+gap:lo), right=Math.asin(i<count-1?hi-gap:hi);
    for(let j=0;j<=steps;j++) {
      const joint=j===0 || j===steps;
      const t=(j-(i?1:0))/(steps-(i?1:0)-(i<count-1?1:0));
      const u=j===0?lo:j===steps?hi:Math.sin(left+(right-left)*t);
      const edge=Math.sqrt(1-u*u);
      const k=pos.length/3;
      for(let row=0;row<(joint && edge===0?1:3);row++) {
        const v=(row-1)*edge;
        pos.push(u*radius,v*radius,0);
        const brightness=tone*(joint?.57:1)*(row===1?1.06:.81);
        rgb.push(brightness,brightness,brightness*.963);
        uv.push(headTile+(a*.327)%1+radius*(u+drift*v)*.89, a*.916+radius*v*.89);
      }
      if(!j)continue;
      if(i===0&&j===1)idx.push(k-1,k,k+1,k-1,k+1,k+2);
      else if(u===1)idx.push(k-3,k,k-2,k-2,k,k-1);
      else for(let h=k;h<=k+1;h++)idx.push(h-3,h,h+1,h-3,h+1,h-2);
    }
  }
  const head=new THREE.BufferGeometry();
  for(const [attr,data,size] of [['position',pos,3],['uv',uv,2],['color',rgb,3]])
    head.setAttribute(attr,new THREE.Float32BufferAttribute(data,size));
  head.setIndex(idx);
  head.computeVertexNormals();
  head.userData.detailUV=true;
  return head;
}

// The scan runs along V. Map a plank in its own frame, so the grain
// stays along its length even on an inclined batten. Carry the pattern
// around the bevel and give the ends a shorter cut.
export function oakBoard(d,x,y,z,w,h,depth,color,radius=0,angle=0) {
  const bar=d.box(0,0,0,w,h,depth,color,'wood',radius);
  const p=bar.attributes.position, uv=[];
  for(let j=0;j<p.count;j++) {
    const a=p.getX(j), b=p.getY(j), c=p.getZ(j);
    uv.push(x+.6*y+.36*z+.81*b+.69*c,z+.87*a+.32*c);
  }
  bar.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  bar.userData.detailUV=true;
  if(angle)bar.rotateZ(angle);
  return bar.translate(x,y,z);
}

// Work in the cooper's frame, with the stave length along Y. Each
// [radius, height] station is shared by all the staves and ironwork.
// Separate the end grain from the side and the inside return so shading
// never rounds the whole thickness of a stave into a torus.
export function stavedShell(section,count,phase,thickness,recess,both=true) {
  const pos=[], uv=[], tones=[], indices=[];
  const step=2*Math.PI/count;
  const [r0,h0]=section[0], [r1,h1]=section.at(-1);
  for(let i=0;i<count;i++) {
    const a=i*step, b=((i+1)%count)*step;
    const ux=Math.sin(a), uz=Math.cos(a), dx=Math.sin(b)-ux, dz=Math.cos(b)-uz;
    const salt=phase+i*7.473, honey=.96+.148*Math.sin(salt);
    // Each board carries one continuous run of long grain. Only the
    // first and last few millimetres darken at a joint.
    function course(points,light) {
      let v=.89*Math.sin(salt*1.36);
      for(let j=0;j<points.length;j++) {
        const [r,h]=points[j];
        if(j)v+=.89*Math.hypot(r-points[j-1][0],h-points[j-1][1]);
        for(const t of [0,.024,.976,1]) {
          const k=pos.length/3, edge=t===0||t===1;
          pos.push(r*(ux+t*dx),h,r*(uz+t*dz));
          const tone=honey*light*(edge?.57:1);
          tones.push(tone,tone*.984,tone*.935);
          uv.push(staveTile+(.367*salt)%1+t*r0*step*.9,v);
          if(j&&t)indices.push(k-5,k-4,k,k-5,k,k-1);
        }
      }
    }
    course(section,1);
    course([[r1,h1],[r1-thickness,h1]],.88);
    course([[r1-thickness,h1],[r1-thickness,h1-recess]],.43);
    if(both) {
      course([[r0-thickness,h0+recess],[r0-thickness,h0]],.43);
      course([[r0-thickness,h0],[r0,h0]],.88);
    }
  }
  const shell=new THREE.BufferGeometry();
  for(const [name,data,n] of [['position',pos,3],['uv',uv,2],['color',tones,3]])
    shell.setAttribute(name,new THREE.Float32BufferAttribute(data,n));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  shell.userData.detailUV=true;
  return shell;
}

// Bend each strap to the underlying shoulders. The rolled edges and
// flat face have distinct normals even on the smallest cellar hoop.
export function ironHoop(section,count,height,width,phase,gauge=.003) {
  function radius(h) {
    const i=section.findIndex((p,j)=>j>0&&p[1]>=h);
    const [a,u]=section[i-1], [b,v]=section[i];
    return a+(b-a)*(h-u)/(v-u);
  }
  const low=height-width*.5, high=height+width*.5;
  const bottom=radius(low), top=radius(high);
  const steps=[[bottom+gauge,low]];
  // One of the shoulders can change slope part way across the strap.
  for(const [r,h] of section)if(h>low&&h<high)steps.push([r+gauge,h]);
  steps.push([top+gauge,high]);
  const face=new THREE.LatheGeometry(steps.map(p=>new THREE.Vector2(...p)),count);
  // Match the lathe's first corner on +Z on both cut edges.
  const edge=(r,h,s)=>new THREE.RingGeometry(r-.0004,r+gauge,count)
    .rotateX(-s*Math.PI/2).rotateY(-Math.PI/2).translate(0,h,0);
  // The two ends overlap on the flat of a single stave. Place a pair
  // of rivets on that lap and offset the joints on neighbouring bands.
  const slope=Math.atan((top-bottom)*Math.cos(Math.PI/count)/width);
  const turn=(Math.floor(phase*11+height*33)+.5)*2*Math.PI/count;
  const depth=(radius(height)+gauge)*Math.cos(Math.PI/count);
  const lapWidth=Math.min(width*1.64,depth*4/count);
  const lap=new THREE.BoxGeometry(lapWidth,width/Math.cos(slope),gauge);
  const joint=mergeGeometries([lap.translate(0,0,gauge*.37),...[-1,1].map(k=>
    new THREE.ConeGeometry(gauge*1.93,gauge*1.48,7,1,true)
      .rotateX(Math.PI/2).translate(k*lapWidth*.28,0,gauge*1.39))]);
  joint.rotateX(slope).translate(0,height,depth).rotateY(turn);
  return mergeGeometries([face,edge(bottom,low,-1),edge(top,high,1),joint]);
}

// Upright casks are retired stock, including the supports beneath the
// tasting tables. Leave the bilge clear between the two sets of hoops.
export function cask(d,x,y,z) {
  const phase=x*17.7+z*9.39, count=24;
  const section=[[.414,0],[.446,.28],[.458,.57],[.446,.86],[.414,1.14]];
  const body=stavedShell(section,count,phase,.032,.04,false);
  d.add(body.translate(x,y,z),0x956c49,'wood');
  const head=oakHead(.386,phase,8);
  d.add(head.rotateX(-Math.PI/2).rotateY(phase).translate(x,y+1.102,z),0xb58a5e,'wood');
  const local=(u,v)=>[x+Math.cos(phase)*u+Math.sin(phase)*v,y+1.104,z-Math.sin(phase)*u+Math.cos(phase)*v];
  const plug=local(.178,.085);
  d.rod(plug,[plug[0],plug[1]+.009,plug[2]],.029,0x745331,'wood',9);

  const metal=[];
  for(const h of [.031,.123,.298,.842,1.017,1.109]) {
    const hoop=ironHoop(section,count,h,h<.06||h>1.08?.041:.031,phase);
    const tone=Math.cos(phase+h*7);
    metal.push(d.add(hoop.translate(x,y,z),tone<-.4?0x74675c:0x787872,'metal'));
  }
  // A plain lathe has the same outer facets, without the colour seams.
  const hull=new THREE.LatheGeometry(section.map(p=>new THREE.Vector2(...p)),count)
    .translate(x,y,z);
  solidParts(d.level,'wood',[hull,head]);
  solidParts(d.level,'metal',metal);
}

import * as THREE from 'three';
import { ageSign, signMaterial, signPanel } from './Signage.js';

const sides = [-1,1];
const { PI, sin, cos } = Math;

// A longitudinal chart for sawn timber. Keep the grain parallel to the
// longest edge on the posts as well as on the horizontal ceiling boards.
export function plank(level,x,y,z,w,h,depth) {
  const g = new THREE.BoxGeometry(w,h,depth);
  const {position:p, uv, normal:n} = g.attributes;
  const length = Math.max(w,h,depth);
  for (let i=0; i<p.count; i++) {
    const end = n.getX(i) ? w : n.getY(i) ? h : depth;
    const along = length === end ? .22 : 1.38;
    const u = n.getX(i) ? p.getZ(i) : p.getX(i);
    const v = n.getY(i) ? p.getZ(i) : p.getY(i);
    const flip = end !== length && (n.getY(i) ? depth : h) === length;
    uv.setXY(i,(flip?v:u)/along + x*.37, (flip?u:v)/.74 + y*1.46 + z*.57);
  }
  level.mesh('wood',g.translate(x,y,z),{cast:false});
}

// The western weaving hall sits three metres downhill of the eastern one.
export const soukZ = side => side < 0 ? 24 : 21;

export function roofBeams(level,x) {
  for (let j=-10; j<=10; j++) {
    plank(level,x+j*.31,4.68+.007*sin(j*12),soukZ(x),.304,.074,9.8);
  }
  for (let j=-4; j<=4; j++) {
    const z = soukZ(x) + j*1.13+.06;
    if (Math.abs(j)===2) continue;
    plank(level,x,4.513,z,6.66,.294,.192);
  }
}

// Tapered hollow bronze casting, lip and clapper. The forward edge
// clears the stone course even when looking up from fountain height.
export function belfry(d) {
  const z = -8.74;
  d.box(0,13.93,z,3.77,.36,.41,0x865434,'wood');
  for (const s of sides) {
    d.box(s*1.774,13.937,-9.7,.313,.337,4.21,0x67482e,'wood');
    d.box(s*1.48,13.73,z,.16,.53,.59,0x765233,'metal');
    d.box(0,14.07,-9.7+s*1.11,4.2,.21,.23,0x67482e,'wood');
  }
  const profile = [[.86,12.74],[.98,12.76],[.96,12.83],[.87,12.9],
    [.75,13.1],[.61,13.56],[.53,13.63],[.24,13.71],[.17,13.82]];
  const turn = (shape,c) => d.add(new THREE.LatheGeometry(shape.map(([r,y])=>new THREE.Vector2(r,y)),20)
    .translate(0,0,z),c,'metal');
  turn(profile,0x98794a);
  d.add(new THREE.CircleGeometry(.62,16).rotateX(PI/2).translate(0,13.55,z),0x483022,'metal');
  turn([[.57,13.55],[.68,13.1],[.86,12.74]],0x392d22);
  for (const [r,y] of [[.969,12.8],[.865,12.93],[.645,13.52]]) {
    turn([[r,y-.031],[r+.019,y],[r-.01,y+.037]],0xd9ab63);
  }
  d.rod([0,12.59,z],[0,13.84,z],.074,0x764526);
  d.add(new THREE.SphereGeometry(.165,8,6).translate(0,12.61,z),0xb98a5b,'metal');
}

export function campanileDoor(level,d) {
  // Front face of the original door blank is at -7.095.
  for (const side of sides) {
    const x=side*.412;
    for (let i=-2;i<=2;i++) plank(level,x+i*.156,1.292,-7.077,.151,2.49,.092);
    for (const y of [.14,1.27,2.44]) {
      plank(level,x,y,-7.019,.81,.149,.058);
      for(const t of sides) d.bolt(x+t*.32,y,-6.995,.036,0xb88739);
    }
    for(const t of sides) plank(level,x+t*.36,1.293,-7.004,.083,2.52,.054);
    const boss=(r,thick,y,c) => d.add(new THREE.TorusGeometry(r,thick,4,16)
      .translate(x,y,-6.982),c,'metal');
    boss(.241,.024,1.847,0x593622);
    boss(.079,.021,1.847,0xb27839);
    for(let i=0;i<12;i++) {
      const a=i*PI/6;
      d.box(x+.151*sin(a),1.847+.151*cos(a),-7.006,.041,.147,.062,0xac6d35,'wood',0,0,0,-a);
    }
    d.bolt(x,1.847,-7.012,.058,0xd19b52);
    d.bolt(x,1.27,-6.997,.074,0x66472e);
    boss(.096,.023,1.161,0xb4894b);
    for(let i=0;i<5;i++) d.box(side*.959,.272+i*.497,-7.058,.234,.479,.216,
      i%2 ? 0xefcca4 : 0xe0b686,'stone');
  }
  d.box(0,.049,-7.052,2.18,.095,.349,0xc4a281,'stone');
  d.box(0,2.666,-7.076,2.198,.325,.304,0xe4b885,'stone');
  d.box(0,2.882,-7.062,2.35,.113,.387,0xfad7a6,'stone');
}

// Keep the same frond mesh and wind shader if palm.webp cannot decode.
// Trace each leaflet back to a point on the central rib, then taper the tips.
export function fallbackPalm() {
  const width=128, height=48, pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const u=(x+.5)/width, v=(y+.5)/height*2-1;
    const reach=Math.abs(v), root=u-.19*reach;
    const length=.96*sin(PI*Math.max(0,root));
    const phase=root*18+(v>0 ? .27 : 0);
    const rib=reach<.033;
    const leaflet=reach<length && phase%1<.76-.36*reach;
    const i=4*(y*width+x);
    pixels[i]=rib?139:76+33*reach;
    pixels[i+1]=rib?148:107+32*reach;
    pixels[i+2]=rib?62:37+17*reach;
    pixels[i+3]=rib||leaflet ? 255 : 0;
  }
  const map=new THREE.DataTexture(pixels,width,height);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// One bowed midrib, two folded half blades. The atlas leaf runs from
// stem (u=0) to tip (u=1), which also controls wind travel.
export function palmCrown(level,mat,x,y,z,wide) {
  const n=22, steps=9;
  for(let i=0;i<n;i++) {
    const a=i*2.4+x+z, t=i/n;
    const len=(2.58-1.78*t*t)*(wide?1.14:.96)*(1+.075*sin(a));
    const lift=.13+2.62*t+.29*sin(5*a);
    const g=new THREE.PlaneGeometry(1,1,steps,2);
    const {position,uv}=g.attributes;
    for(let j=0;j<position.count;j++) {
      const u=uv.getX(j), v=2*uv.getY(j)-1;
      const width=.36*(1-.22*t);
      const curl=.17+.077*cos(a+u*3);
      const h=lift*u+(1.35-2.21*u)*u - Math.abs(v)*curl + v*.087*cos(3*a+2*u);
      position.setXYZ(j,u*len,h,-v*width+.118*u*u*sin(a));
    }
    g.computeVertexNormals();
    level.mesh(mat,g.rotateY(a).translate(x,y,z));
  }
}

// Pack three varieties and three shades of ripeness in a single rind texture.
// Darken the underside that rests against the other fruit in the crate.
export function citrus(level) {
  const texels=new Uint8Array(384*384*4);
  const palette=[
    [0xffd416,0xf5db1e,0xffe238],
    [0xff8e08,0xff9c12,0xff8307],
    [0xff900c,0xffa014,0xff8307],
  ];
  const blushTint=[.062,.55,.32], dryStem=[108,77,31];
  let seed=119997;
  for(let y=0;y<384;y++) for(let x=0;x<384;x++) {
    const variety=Math.floor(y/128), color=palette[variety][Math.floor(x/128)];
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const rand=(seed>>>24)/255;
    const mottling=sin(x*.078+cos(y*.16))*cos(y*.13)*.073;
    // Orange skin stays visible below the uneven blush on a Tarocco.
    // A small dry calyx follows the shared pole of the two UV charts.
    const blush=variety!==2?0:Math.max(0,.34+.5*cos(y*.062+sin(x*.071))+.23*sin(x*.052)+mottling);
    const calyx=Math.max(0,Math.min(1,(y%128-116+1.36*sin(x*.39))/2));
    const light=.767+.233*Math.min(1,y%128/83)+mottling+.079*(rand-.5)-(rand>.987 ? .117 : 0);
    const i=4*(y*384+x);
    for(let k=0;k<3;k++) {
      const tone=(color>>>(16-k*8)&255)*(1-blush*blushTint[k]);
      texels[i+k]=Math.min(255,light*(tone*(1-calyx)+calyx*dryStem[k]));
    }
    // Waxy patches between dimples share the same sample as the peel.
    texels[i+3]=Math.round(135+460*mottling+98*(rand-.5)+(rand>.987 ? 28 : 0));
  }
  const map=new THREE.DataTexture(texels,384,384);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  const rind=new THREE.MeshStandardMaterial({map,name:'citrus',roughness:.255,envMapIntensity:1.44});
  // The prop shader switches between planar grime projections at |Ny|=.5.
  // Keep indoor bounce and grade, but use the curved peel UVs for all
  // variation. A planar mask leaves a straight line across each lemon.
  level.mats.applyUnify(rind,{grime:0,wet:0,rmin:0,contact:0,streaks:0,sat:1});
  const compile=rind.onBeforeCompile;
  const key=rind.customProgramCacheKey()+'|saffronRind';
  rind.customProgramCacheKey=()=>key;
  rind.onBeforeCompile=(shader,renderer)=>{
    compile.call(rind,shader,renderer);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <lights_physical_fragment>',`
        #ifdef USE_MAP
          diffuseColor.a = 1.;
          float rindGrain = sampledDiffuseColor.a - .5;
          // These trays sit under canvas. The peel keeps its waxy finish
          // when rain hits the street outside.
          roughnessFactor = clamp(roughness + .37*rindGrain, .17, .43);
          // Mikkelsen's surface gradient in view space. Alpha already
          // carries the mip-filtered dimples. Let a rough pit sink into
          // the highlight without another texture lookup or UV seam.
          vec3 peelX = dFdx(-vViewPosition), peelY = dFdy(-vViewPosition);
          vec3 peelU = cross(peelY,normal), peelV = cross(normal,peelX);
          float peelArea = dot(peelX,peelU);
          vec3 slope = dFdx(rindGrain)*peelU + dFdy(rindGrain)*peelV;
          slope *= .00042 * sign(peelArea) / max(1.e-8,abs(peelArea));
          // Bound the tilt at grazing angles so a sub-pixel glint
          // cannot jump from the rim to the center of a specular lobe.
          normal = normalize(normal + slope*inversesqrt(1. + 64.*dot(slope,slope)));
        #endif
        #include <lights_physical_fragment>
      `)
      .replace('#include <opaque_fragment>',`
        #ifdef USE_MAP
          // A broad skylight reflection follows the curved shoulders.
          vec3 eye = normalize(vViewPosition);
          vec3 skyRay = transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix);
          float skylight = smoothstep(.44,.97,skyRay.y);
          float fill = clamp(3.*reflectedLight.indirectDiffuse.r/max(.01,diffuseColor.r),0.,1.);
          outgoingLight += vec3(.68,.82,1.) * skylight * fill * (.021-.019*rindGrain);
        #endif
        #include <opaque_fragment>
      `);
  };
  return rind;
}

// Barrel tiles project beyond the old flat coping. A broken terracotta
// silhouette catches the last strip of sunlight above the balconies.
export function eaves(d,x,y,z,width,yaw) {
  const span=width-.134;
  const count=Math.ceil(span/.269);
  const radius=span/count*.523;
  // The lower return buries both edges of each tile, even from below.
  const course=new THREE.BoxGeometry(span,.106,.694);
  d.add(course.translate(0,.077,.032).rotateY(yaw).translate(x,y,z),0x884632,'stone');
  for(let i=0;i<count;i++) {
    const u=span*((i+.5)/count-.5);
    const g=new THREE.CylinderGeometry(radius,radius,.711,4,1,true,0,PI);
    g.rotateZ(PI/2).rotateY(-PI/2).rotateX(.076).translate(u,.088+.008*cos(u*13),.058);
    d.add(g.rotateY(yaw).translate(x,y,z),[0xbf693e,0xb2542a,0xca7853,0x9d432a][i%4],'stone');
  }
}

// Rain follows the overhangs and gathers behind the projecting capitals.
// Stay within the solid faces so no decal spans a doorway.
export function runoff(level) {
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  for(const side of sides) {
    const x=side*.86;
    level.decalA('leak2',v(x,6.28,-7.2),v(0,0,1),.82,2.32,0,{flip:side===1});
    level.decalA('leak1',v(side*1.83,9.01,-7.2),v(0,0,1),.86,2.69);
    // One crack starts at the lintel. A mirrored pair reads as decoration.
    if (side<0) level.decalA('crack',v(-1.562,2.91,-7.2),v(0,0,1),1.08,.713,-.51);
    for(const u of [4.3,11.3]) for(const t of sides) {
      const f=u>10?-side:side;
      for(const [w,z] of [[.275,2.23],[.28,3.78]]) {
        const h=1.06+1.069*cos(u*3+z+t)**2;
        level.decalA(w<.28?'leak1':'leak3',v(side*u+w*f,4.69-h/2,soukZ(side)+t*z),v(f,0,0),
          w<.28?.586:2.39,h,0,{flip:t===1});
      }
    }
  }
}

// Painted tiles above the side gates name the street behind each arch.
export function lanePlaques(level,d) {
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=384;
  const c=canvas.getContext('2d');
  for(const side of sides) {
    const ink=side<0?'#283e6c':'#fef2c8',field=side<0?'#ffedbd':'#24555d';
    c.save();
    // The north gate uses the top half of the canvas for CISTERNA.
    c.translate(0,side>0?0:192);
    c.fillStyle='#664c37'; c.fillRect(0,0,512,192);
    c.fillStyle=ink; c.fillRect(6,6,500,180);
    c.fillStyle=field; c.fillRect(12,12,488,168);
    c.strokeStyle='#c89340'; c.lineWidth=3; c.strokeRect(19,19,474,154);
    c.fillStyle=ink; c.font='bold 72px Georgia,serif'; c.textAlign='center';
    c.fillText(side<0?'MERCATO':'CISTERNA',215,136,324);
    c.beginPath();
    for(const [x,y] of [[419,145],[419,100],[404,100],[428,70],[452,100],[437,100],[437,145]]) c.lineTo(x,y);
    c.fill();
    for(const s of sides) {
      c.fillStyle='#547838';
      c.beginPath(); c.ellipse(245+s*38,41,22,9,s*.4,0,PI*2); c.fill();
      c.fillStyle=side<0?'#edaa25':'#91cfce';
      c.beginPath(); c.ellipse(245+s*17,52,14,19,-s*.4,0,PI*2); c.fill();
      c.fillStyle='#fff3c9'; c.beginPath(); c.arc(242+s*17,47,4,0,PI*2); c.fill();
    }
    ageSign(c,0,0,512,192,733+side);
    c.restore();
  }
  const mat=signMaterial(canvas,'laneTile',.17,.52);
  for (const s of sides) for (const f of sides) {
    const x=s*39.9,z=f*8.818,y=5.48;
    const yaw=f<0?0:PI;
    d.box(x,y,z+f*.044,2.165,.828,.077,0x965d33,'stone',0,yaw);
    const g=signPanel(2.1,.788);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setY(i,(uv.getY(i)*.98+.01+(f<0?1:0))/2);
    level.mesh(mat,g.rotateY(yaw).translate(x,y,z),{cast:false});
    for(const h of sides) for(const k of sides) d.bolt(x+k*.957,y+h*.314,z-f*.008,.029,0x705342,0,0,-f);
  }
}

// Short, chipped courses emerge where the foot of the render has worn
// away. Each patch has a ragged upper edge and tapers into the wall.
export function exposedStone(d,x,z,yaw,span,floor,seed) {
  const shades=[0xa07d62,0xba8868,0xc49c74,0xac8259,0xad8868];
  const count=Math.round(span/.38);
  for(let k=0;k<count;k++) {
    const rows=Math.round(1.62+1.44*cos(1.17*k+seed));
    for(let j=0;j<rows;j++) {
      const a=k*2.4+j*1.4+seed;
      const w=span/count*.493,h=.097;
      const u=(k+.5-count*.5)*span/count+(j%2 ? .105 : 0);
      const y=floor+.103+j*.195;
      const rim=j===rows-1, n=span>1 ? 12 : 4;
      // A thin border of broken plaster runs beyond the last exposed
      // course. Follow the same fractures with the darker mortar below.
      const edge=[];
      for(let i=0;i<=n;i++) {
        const t=i/n, q=a*4.19+i*2.41;
        const v=rim ? .36+.52*sin(a+t*5.8)+.23*sin(q)+.15*cos(q*4.8) : .94+.041*sin(q);
        edge.push([.98-1.96*t,v]);
      }
      for(const layer of [0,1]) {
        const path=new THREE.Shape();
        const width=w*(layer ? .94 : 1);
        path.moveTo(-width*.92,-h*.9);
        path.lineTo(-.35*width,-h);
        path.lineTo(.75*width,-h*.92);
        path.lineTo(width,-h*.71);
        for(const [t,v] of edge) {
          const chip=.08*sin(a+t*31.81)+.085*cos(a*2-t*21);
          // An irregular rim can meet the staggered bottom of the next course.
          const height=Math.min(.985,v+(layer ? -.09 : rim ? .23+chip : .02));
          path.lineTo(width*t,h*height);
        }
        path.lineTo(-width,-h*.58);
        const shape=new THREE.ShapeGeometry(path);
        const tint=layer ? shades[(k+3*j)%5] : 0x93816a;
        const depth=layer ? .002+.001*cos(a) : -.0012;
        d.add(shape.translate(u,y,depth).rotateY(yaw).translate(x,0,z),tint,'stone');
      }
    }
  }
}

// A scroll under the lamp arm and a little cast-iron escutcheon hold
// the fitting to the plaster. The hooks leave the aisle below them open.
export function sconce(d,wall,z,side) {
  const iron=0x493327;
  d.box(wall+side*.018,3.289,z,.063,.625,.161,iron,'metal');
  for(const y of [3.056,3.525]) d.bolt(wall+.047*side,y,z,.037,0xad7843,side,0,0);
  for(const [x,y,r] of [[.166,3.398,.106],[.369,3.433,.059],[.57,3.435,.055]]) {
    d.add(new THREE.TorusGeometry(r,.015,4,12).translate(wall+x*side,y,z),iron,'metal');
  }
  d.rod([wall+side*.587,3.212,z],[wall+side*.587,3.539,z],.033,iron,'metal',6);
}

// Only the edges below the two flowering walls collect fallen bracts.
// The centre of the cobbled lane stays clear.
export function petals(d,side) {
  for (let j=0;j<43;j++) {
    const t=j*2.4+side;
    const u=40.16+1.22*cos(t),v=12.55-.956*sin(t*8.16)**4;
    const r=.016+.024*sin(t*1.39)**2;
    const g=new THREE.CircleGeometry(r,5);
    const p=g.attributes.position;
    p.setZ(2,.011);
    p.setZ(3,.004);
    g.computeVertexNormals();
    g.scale(1,.617,1).rotateZ(t).rotateX(-PI/2).translate(u*side,.009+j*.00007,-v*side);
    d.add(g,[0xa53258,0xc05178,0xcb5972,0x91603a][j%4],'leaf');
  }
}

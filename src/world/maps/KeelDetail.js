import * as THREE from 'three';
import { berthGates, freightDecks, iceCuts, iceSpur, millDrums, reeferShelf, screenDepth, screenZ, yardBox } from './KeelLanes.js';
import { winterYard } from './KeelShipyard.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { DetailLayer, combineDetail, detailMaterial } from '../DetailLayer.js';

const half = Math.PI / 2, sides = [-1,1];
const cold = 0xa4b7c1, rust = 0xad4130, ink = 0x22313a, gold = 0xffb336;
const noise = new ImprovedNoise();

// Subdivide the mountain triangles in world space. Keep the original extrema:
// each shelf remains inside its baked visibility bounds. Shared vertices give
// each band a smooth normal field, with creases at changes of material.
export function sculpt(g, steps, amount, band=-1) {
  g.computeBoundingBox();
  const {min,max}=g.boundingBox, src=g.attributes.position;
  const v=[], ix=[], ids=new Map();
  function point(a,b,c,wa,wb,wc) {
    const x=(wa*src.getX(a)+wb*src.getX(b)+wc*src.getX(c))/steps;
    let y=(wa*src.getY(a)+wb*src.getY(b)+wc*src.getY(c))/steps;
    const z=(wa*src.getZ(a)+wb*src.getZ(b)+wc*src.getZ(c))/steps;
    const key=Math.round(x*1000)+','+Math.round(y*1000)+','+Math.round(z*1000);
    if(ids.has(key)) return ids.get(key);
    if (Math.max(wa,wb,wc)<steps) {
      const fold=noise.noise(x*0.15,y*0.13,z*0.16);
      const vein=noise.noise(x*0.39,y*0.36,z*0.34);
      // Join the three material bands at their original shared edge.
      // The middle band alternates triangles from the lower and upper ring.
      const summit=band===2;
      const t=(summit || a%6===0 ? wb : wb+wc)/steps;
      const taper=band<0 ? 1 : 4*t*(1-t);
      if (summit && t>0) {
        // Lift an asymmetric shoulder toward the crown. Snow caps vary from
        // long sloping ridges to broad rounded summits, with no point at the top.
        const exponent=3.45+1.42*Math.sin(x*0.46+z*0.27);
        y=max.y-(max.y-y)*Math.pow(1-t,exponent-1);
      }
      y=THREE.MathUtils.clamp(y+amount*taper*(fold+0.39*vein)*(summit?0.36:0.72),min.y,max.y);
    }
    const id=v.length/3;
    ids.set(key,id); v.push(x,y,z);
    return id;
  }
  for(let i=0;i<src.count;i+=3) {
    const vertex=(r,c)=>point(i,i+1,i+2,steps-r-c,r,c);
    for(let a=0;a<steps;a++) for(let b=0;b<steps-a;b++) {
      const u=vertex(a+1,b), w=vertex(a,b+1);
      ix.push(vertex(a,b),u,w);
      if(a+b+1<steps) ix.push(u,vertex(a+1,b+1),w);
    }
  }
  const geom=new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
  geom.setIndex(ix);
  geom.computeVertexNormals();
  return geom;
}

// The 90 m cliff runs along the edge of the play area. Split after computing
// normals so the end tiles can be trimmed by the main and scoped frusta
// without lighting seams across the retained strips.
function cliffStrips(d, geometry, nx, ny) {
  const step = nx / 8;
  for (let start = 0; start < nx; start += step) {
    const strip = new THREE.PlaneGeometry(1, 1, step, ny);
    for (const key of ['position','normal','color']) {
      const source = geometry.attributes[key].array;
      const data = new Float32Array((step + 1) * (ny + 1) * 3);
      for (let row = 0; row <= ny; row++) {
        const index = (row * (nx + 1) + start) * 3;
        data.set(source.subarray(index, index + (step + 1) * 3), row * (step + 1) * 3);
      }
      strip.setAttribute(key, new THREE.BufferAttribute(data, 3));
    }
    d.add(strip,0xffffff,'stone');
  }
}

// Drifting snow forms windward ridges with a shallow apron. The back row
// tucks inside the supporting wall and the toe disappears into the floor.
// A cut can expose either end of the bank. Curl the shoulder back
// into the floor there so there is no paper-thin overhang.
function snowBank(d, from, to, width, height, x, z, y, angle) {
  const n=Math.ceil((to-from)*2.6), rows=4;
  const g=new THREE.PlaneGeometry(1,1,n,rows);
  const pos=g.attributes.position;
  const c=Math.cos(angle), s=Math.sin(angle);
  const tint=new THREE.Color(), colors=[];
  for(let k=0;k<=n;k++) {
    const u=from+(to-from)*k/n;
    const xx=x+u*c, zz=z-u*s;
    const scallop=noise.noise(xx*0.39,zz*0.39,1.21);
    const fine=noise.noise(xx*1.39,zz*1.39,0.18);
    const shape=THREE.MathUtils.clamp(0.64+0.71*scallop+0.25*fine,0.18,1.2);
    const end=THREE.MathUtils.smoothstep(Math.min(u-from,to-u),0,.44+.33*width);
    for(let j=0;j<=rows;j++) {
      const f=j/rows;
      const v=-.075+width*f*(.45+.84*shape)*(.48+.52*end);
      const mound=(1-f)*(1-f)*(1+f*(1.2+fine));
      const h=height*shape*mound*end;
      pos.setXYZ(k+(n+1)*j,xx+v*s,y+h-0.027,zz+v*c);
    }
  }
  for(let i=0;i<pos.count;i++) {
    const f=Math.floor(i/(n+1))/rows;
    tint.setRGB(0.59,0.76,0.88).multiplyScalar(0.77+0.49*Math.sin(f*Math.PI));
    colors.push(tint.r,tint.g,tint.b);
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

// Striated ice at the base of the calving face. Follow the shallow cut
// at shoulder height, then let each fractured slab lean out independently.
// The last two rows carry the crust back over the edge into the ice.
function iceCrust(d,x,z,w,h,depth,yaw,edges) {
  const corners=[[-1,1],[1,1],[1,-1],[-1,-1]];
  const slate=new THREE.Color(0x1c5773), frost=new THREE.Color(0xebf8ff);
  const tint=new THREE.Color(), ledge=Math.abs(x)>0 && Math.abs(x)<20;
  const section=[0,0.044,0.127,0.29,0.5,0.71,0.873,0.956,1];
  for (const edge of edges) {
    const i='FRBL'.indexOf(edge);
    const [a,b]=corners[i], [c,e]=corners[(i+1)%4];
    const length=a===c ? depth : w;
    const apron=ledge && edge==='F';
    const rows=ledge && Math.abs(x)<11 ? 11 : ledge ? 8 : 10;
    const cuts=Math.max(1,Math.round(length/(apron ? 1.34 : ledge ? 2.5 : 1.94))), n=cuts*8;
    // Omit the buried portion of the shared faces between the spur,
    // refrigerated freight decks and the two lower machine shelves.
    const end=edge==='L' || edge==='R';
    const first=end && x===0 ? 6 : ledge && end && x*a>0 && Math.abs(x)<11 ? 5 : 0;
    const g=new THREE.PlaneGeometry(1,1,n,rows+2-first), p=g.attributes.position;
    const colors=[];
    for (let j=rows+2;j>=first;j--) {
      const f=Math.min(j/rows,1);
      // Give adjacent fractures independent widths and inclinations. A
      // few die away just above the ground, where the flow closes them.
      const seam=m=>m===0 || m===cuts ? m : m+THREE.MathUtils.clamp(
        0.31*Math.sin(3.86*m+x)+(f-0.5)*0.86*Math.cos(4.51*m+z),-0.421,0.421);
      for (let k=0;k<=n;k++) {
        // Concentrate columns near the joints, where the ice splinters.
        const block=Math.min(cuts-1,Math.floor(k/8));
        const r=k-8*block;
        const t=THREE.MathUtils.lerp(seam(block),seam(block+1),section[r])/cuts;
        const u=THREE.MathUtils.lerp(a,c,t), v=THREE.MathUtils.lerp(b,e,t);
        const px=x+u*w/2, pz=z+v*depth/2;
        const edgeIndex=block+(r>4?1:0);
        const joint=edgeIndex===0 || edgeIndex===cuts ? 1 :
          THREE.MathUtils.smoothstep(f,0,0.6)+0.91+0.66*Math.cos(x+3.2*edgeIndex);
        const split=Math.min(1,joint)*(r===0 || r===8 ? 1 : r===1 || r===7 ? 0.55 : 0);
        const ridges=noise.noise(px*0.53,pz*0.53,0.6);
        const chip=noise.noise(px*1.4,f*5.8,pz*1.4);
        // The grain follows angled strata through the fault. On the
        // two landings keep a thin wind lip underneath the freight.
        const lean=Math.sin(3.73*block+z);
        const apex=0.49+0.24*lean;
        const tooth=Math.min(section[r]/apex,(1-section[r])/(1-apex));
        const crest=0.38+0.62*ridges+0.37*chip-0.32*split
          +tooth*(0.67+0.48*Math.sin(7.5*block+x));
        // On the central spur a tilted slab has broken across the older
        // vertical splits. Roll its high edge over onto a lower terrace.
        // Taper before the corner so the return still shares its edge.
        const spur=x===iceSpur[0] && edge==='F' ? 1-THREE.MathUtils.smoothstep(Math.abs(u),.71,1) : 0;
        const breakLine=f-.75+.16*u;
        const shelf=THREE.MathUtils.smoothstep(breakLine,-.036,.08);
        const cut=spur*THREE.MathUtils.smoothstep(f,.48,1);
        const eroded=apron ? 1-THREE.MathUtils.smoothstep(Math.abs(u),.74,.98) : 0;
        const curl=Math.max(-.021,.053+.27*crest+.16*chip+.071*lean-.086*split);
        const crown=ledge ? THREE.MathUtils.lerp(.059+.15*crest,curl,eroded)
          : Math.max(-.03,crest+cut*(.45*u-.34+.29*lean*tooth));
        let y=f*(h+crown)-0.043;
        const vein=noise.noise(px*0.22,2.31*y+0.41*ridges,pz*0.39);
        const reach=THREE.MathUtils.smoothstep(y,z<-31 ? 3.08 : 2.02,h-0.36);
        const anchor=z<-31 ? 0.069 : 0.119;
        const foot=0.086*(1-THREE.MathUtils.smoothstep(y,0,0.82));
        const shoulder=reach*(ledge ? .34+.28*eroded : 1);
        let bulge=anchor+foot+shoulder*(0.34+0.29*ridges)
          +(0.09+0.28*shoulder)*(chip+0.57*vein-0.82*split)
          +0.41*shoulder*lean*tooth
          +spur*shoulder*(.31-.46*shelf+.23*u+.14*lean*tooth);
        // The working shelf has a level bed behind this ragged lip.
        // A shear across the vertical fractures leaves a broken step.
        if(apron) {
          const breakAt=.54+.11*lean+.067*(t-.5);
          const undercut=THREE.MathUtils.smoothstep(f,breakAt-.13,breakAt+.04);
          bulge+=eroded*reach*(.21*undercut-.093+.19*chip+.083*vein-.063*split);
          y+=eroded*Math.sin(Math.PI*f)*(.146*chip+.106*lean+.113*tooth);
        }
        // Keep the valleys in front of the positive Z deflection of
        // iceFoot. Ease into the limit so the faults retain their shape.
        if (v===1) {
          const clearance=0.048+0.145*THREE.MathUtils.smoothstep(y,1.9,4);
          bulge=0.5*(bulge+clearance+Math.hypot(bulge-clearance,0.042));
        }
        if (j>rows) {
          bulge=j===rows+1 ? -.16 : -.48;
          y=j===rows+1 ? h+Math.max(.11,crown+.03) : h-.13;
          if(apron && j===rows+1) {
            bulge+=eroded*(.12*chip+.083*lean);
            y=THREE.MathUtils.lerp(y,h+.036+.74*crown+.067*chip,eroded);
          }
        }
        if ((k===0 && !edges.includes('FRBL'[(i+3)%4])) ||
            (k===n && !edges.includes('FRBL'[(i+1)%4]))) {
          bulge=j>rows ? -0.19*(j-rows+1) : -0.18;
          y=Math.min(y,h-0.1);
        }
        // Both faces use the same sample at a corner. Roll the lip
        // inward on both axes to leave no visible edge on the return.
        const dx=u*(a===c ? 1 : Math.abs(u)**5);
        const dz=v*(b===e ? 1 : Math.abs(v)**5);
        p.setXYZ(k+(rows+2-j)*(n+1),px+bulge*dx,y,pz+bulge*dz);
        const tone=0.5+0.28*f+0.45*vein+0.54*chip-0.42*split+(j>=rows ? 0.24 : 0)
          -.38*spur*Math.max(0,1-Math.abs(breakLine-.08)*8);
        tint.copy(slate).lerp(frost,THREE.MathUtils.clamp(tone,0,1));
        colors.push(tint.r,tint.g,tint.b);
      }
    }
    if (yaw) g.translate(-x,0,-z).rotateY(yaw).translate(x,0,z);
    g.computeVertexNormals();
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    d.add(g,0xffffff,'stone');
  }
}

// Drifted tops of the climbable refrigeration ledges. A small curl of
// snow along the steel lip falls back to the landing, then rises again
// into the run-out at the foot of the glacier behind it.
function frostShelf(d,side) {
  const n=34;
  const rows=[[-26.99,-0.17],[-26.65,0.02],[-26.89,0.087],[-27.32,0.032],
    [-28.7,0.021],[-30.45,0.017],[-32.18,0.046],[-32.97,0.27],[-33.83,0.75]];
  const g=new THREE.PlaneGeometry(1,1,n,rows.length-1);
  const p=g.attributes.position, colors=[];
  for (let j=rows.length-1;j>=0;j--) {
    const [z,height]=rows[j];
    for (let i=0;i<=n;i++) {
      const x=16*side-5.07+10.14*i/n;
      const wind=noise.noise(x*0.414,z*0.33,0.87);
      const grain=noise.noise(x*2.41,z*1.35,0.06);
      const slope=THREE.MathUtils.smoothstep(-z,31,33.4);
      const lip=j<3 ? 1 : 0;
      const v=z+wind*(0.09+0.135*lip+0.33*slope);
      const up=height+(0.04+0.173*lip+0.64*slope)*(wind+0.4*grain);
      const edge=i===0 || i===n;
      const y=edge ? 4.47 : 4.601+up;
      const light=0.73+0.17*grain+0.29*wind-0.33*slope;
      p.setXYZ(i+(rows.length-1-j)*(n+1),x,y,v);
      colors.push(light*0.87,light*1.1,light*1.22);
    }
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

function glacier(d) {
  // Folded strata run across vertical runoff near the foot of the ice cliff.
  // Keep the base within the plinth. Let the ice overhang only above the walk
  // and fade the overhang beside the two higher, accessible shelves.
  const low = new THREE.Color(0x145675), high = new THREE.Color(0xf2f9fc);
  const col = new THREE.Color();
  iceCrust(d,...iceSpur);
  snowBank(d,-3.32,3.32,0.82,0.63,0,-28.2,0,0);
  // Only the west shelf has a bare end, where the Iceway doglegs
  // past the sign. The other sides all meet solid ice.
  iceCrust(d,-16,-28.56,10,4.56,3.58,0,'L');
  snowBank(d,-1.87,1.82,0.8,0.51,-21,-28.56,0,-half);
  for(const s of sides) {
    for (const cut of iceCuts[s<0 ? 0 : 1]) iceCrust(d,...cut);
    iceCrust(d,...reeferShelf(s));
    frostShelf(d,s);
    // Each fracture runs along a column of the grid. Pack three narrow
    // columns along each side of a split and spread the remaining samples
    // over the broad planes between them. Blocks share the valley floor.
    const span=s<0 ? 14 : 9, nx=24*span, ny=s<0 ? 32 : 16;
    // The cuts fan apart, then bunch up at the hinge of a fold. Map
    // positive widths onto the 90 m frontage so order cannot reverse.
    const seams=[0];
    for(let i=0;i<24;i++)
      seams.push(seams[i]+3.49+1.16*Math.sin(.74*i+s)+.68*Math.cos(3.71*i+s));
    const seam=(b,f)=>b===0||b===24 ? b*3.75-45
      : seams[b]*90/seams[24]-45+(.52-f)*.97*Math.cos(b*2.33+s);
    const first=.375, second=.6875, lipWidth=1/ny, baseRise=11.72;
    const g=new THREE.PlaneGeometry(90,1,nx,ny+2);
    const pos=g.attributes.position, colors=[];
    for(let i=0;i<pos.count;i++) {
      const colIndex=i%(nx+1), block=Math.min(23,Math.floor(colIndex/span));
      const k=colIndex-block*span, row=Math.floor(i/(nx+1))-2;
      const f=1-Math.max(0,row)/ny;
      const edge=Math.min(k,span-k);
      const r=edge===0 ? 0 : edge===1 ? .023 : edge===2 ? .055 : .086+.414*(edge-3)/(span/2-3);
      const t=k>span/2 ? 1-r : r;
      const columnAt=height=>THREE.MathUtils.lerp(seam(block,height),seam(block+1,height),t);
      const sampleX=columnAt(f);
      const ridge=noise.noise(sampleX*.15,21.5,s*3.14);
      const slab=Math.sin(2.43*block+s);
      const fault=Math.cos(block*4.1+s);
      const split=edge===0 ? 1 : edge===1 ? .81 : edge===2 ? .14 : 0;
      // Tilt each shelf independently and compress the two rows at its
      // lip into a short horizontal return. Sink the crest at the faults.
      const lower=.39+.097*slab+.089*(t-.5)*fault;
      const upper=.71+.074*fault-.101*(t-.5)*slab;
      const h=f<=first ? f*lower/first : f<=second
        ? lower+.016+(upper-lower-.016)*(f-first-lipWidth)/(second-first-lipWidth)
        : upper+.016+(.984-upper)*(f-second-lipWidth)/(1-second-lipWidth);
      const chip=noise.noise(sampleX*1.84,.91,s*3.47);
      const rise=Math.max(10,baseRise+2.34*ridge+.68*fault+.75*slab*(t-.5)-.89*split+.51*chip);
      // Ragged seracs over a common shoulder. Offset the peaks toward
      // one edge of each slab and let the occasional split reach all the
      // way through the ridge, leaving a much lower saddle between spires.
      const summit=0.5+0.29*slab;
      const crest=Math.max(0,Math.min(t/summit,(1-t)/(1-summit)));
      const tooth=crest*(1.53+1.23*fault+.84*ridge)
        +.62*Math.max(0,Math.cos(8.5*t+fault))*Math.sin(t*Math.PI);
      const lift=tooth*THREE.MathUtils.smoothstep(f,0.69,1);
      let y=2.64+h*rise+lift;
      // Lean each fracture by its actual elevation. Using the row number
      // folds the narrow triangles back over one another at chipped edges.
      const x=columnAt(h*rise/baseRise)+0.135*lift*slab;
      const melt=noise.noise(x*1.74,y*1.13,s*1.24);
      const strat=noise.noise(x*.24,y*2.12+ridge,s*1.78);
      const shelf=s<0 ? 1-THREE.MathUtils.smoothstep(Math.abs(Math.abs(x)-16),5,7) : 0;
      const room=THREE.MathUtils.clamp((y-3.16-4.08*shelf)/(1.18+.41*slab+.74*chip),0,1);
      // Narrow splinters cross the ledges. Break the snow line where
      // two neighbouring faces are sheared almost flush with each other.
      const tier=f<=first ? 1.39 : f<=second ? .92+.29*slab : .49-.22*fault;
      const depth=tier+.19*slab+.36*(t-.5)*fault+.57*melt+.27*strat-.44*Math.abs(chip);
      let z=33.42-room*THREE.MathUtils.clamp(depth*(1-.94*split),.025,1.66);
      // Carry snow over the crest. The return hides the straight cap of
      // the perimeter wall at the low points between the ice spires.
      if (row===-1) {
        z=33.84+0.47*ridge;
        y+=0.24+0.46*chip;
      } else if (row===-2) {
        z=35.84+0.39*chip;
        y-=1.1+0.54*lift;
      }
      pos.setXYZ(i,-x*s,y,s*z);
      const lip=f===first+lipWidth || f===second+lipWidth || f===1;
      const tone=.51+.45*melt+.36*strat+.08*fault+(lip ? .23 : 0)-.57*split;
      col.copy(low).lerp(high,THREE.MathUtils.clamp(tone,0,1));
      colors.push(col.r,col.g,col.b);
    }
    g.computeVertexNormals();
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    cliffStrips(d,g,nx,ny+2);
    // Carry the windrows forward to the new stepped ice edge. Keep the
    // shallow foot of each drift against its collision face.
    const outer=s<0 ? [[31.04,-23.26,2.32],[25.44,-30.34,8.88]]
      : [[23.3,-26.2,4.6],[28.9,-23.36,6.6]];
    for (const [x,z,width] of [[7.1,-26.54,7.8],[16,-26.77,10],...outer]) {
      snowBank(d,-width/2,width/2,0.77,0.42,x*s,z,0,0);
    }
  }
  snowBank(d,-3.45,3.49,0.71,0.49,-29.88,-26.81,0,half);
  snowBank(d,-3.79,3.79,0.52,0.4,-26.04,-22.32,0,-half-0.32);
  snowBank(d,-1.67,1.67,0.86,0.49,-23.38,-25.47,0,Math.PI-0.32);
}

class Winding extends THREE.Curve {
  getPoint(t,out=new THREE.Vector3()) {
    const a=t*Math.PI*40;
    return out.set(t*2.78-1.39,Math.cos(a)*0.735,Math.sin(a)*0.735);
  }
}

function footpaths(d) {
  // Snow kicked outward in a ragged berm. The contact rim ends below the
  // floor, so silhouettes do not float above concrete from a low camera.
  function drift(x,z,rx,rz,depth) {
    const g=new THREE.SphereGeometry(1,12,4,0,Math.PI*2,0,half);
    const pos=g.attributes.position, color=[];
    const doorway=Math.abs(x)>36;
    for (let i=0;i<pos.count;i++) {
      const a=pos.getX(i), b=pos.getZ(i), c=pos.getY(i);
      const f=noise.noise(x+a*2.2,z+b*1.53,0.32);
      pos.setXYZ(i,x+a*rx*(1.07+0.46*f),depth*c*c*(1.14+0.61*f)-0.018,z+b*rz*(1+0.64*f));
      if(doorway) {
        const grain=0.11+0.75*c*c+0.11*f;
        color.push(grain,grain*0.93,grain*0.86);
      }
    }
    if(doorway) g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
    g.computeVertexNormals();
    // SphereGeometry splits its pole for UVs, including an unused vertex.
    // Give the entire top row one normal to avoid a radial seam.
    for (let i=0;i<=12;i++) g.attributes.normal.setXYZ(i,0,1,0);
    d.add(g,0xedf5f8,'stone');
  }
  for(const s of sides) {
    drift(17.43*s,-27.02,3.48,0.88,0.17);
    for(const t of sides) {
      drift(4.14*s,-21+t*3.62,2.24,0.79,0.15);
      drift(19.62*s,-21+t*2.55,1.9,0.87,0.13);
      for(const z of berthGates) drift(36.73*s,z+t*2.44,1.22,0.96,0.13);
    }
  }
  drift(-29.88,-23.26,0.94,1.08,0.39);
  drift(-24.84,-25.95,0.87,0.69,0.33);
  drift(-27.15,-18.75,0.89,0.93,0.38);
  // Shallow drifts around the pads and stair feet.
  for(const [x,z] of [[4.2,-17.32],[-4.2,-17.32],[9.9,-24.68],[-9.9,-24.68],
    [15.2,-26.85],[-15.2,-26.85],[18.2,-18.13],[-18.2,-18.13]]) {
    for(const s of sides) {
      const g=new THREE.SphereGeometry(1,9,4,0,Math.PI*2,0,half);
      g.scale(1.09+0.2*s,0.113+0.04*s,0.46).translate(x+s*0.53,-0.009,z+0.22*s);
      d.add(g,0xb5cbd7,'stone');
    }
  }
}

// Rigid assemblies share one local mesh per mechanism. The sphere includes
// the whole stroke, so the renderer never has to rebuild it during a swing.
function movingGear(d, name, count, travel, pose) {
  const g = combineDetail(d.batches.get('metal'), 'metal');
  const gear = new THREE.InstancedMesh(g, detailMaterial(d.level, 'metal'), count);
  gear.name = name;
  gear.receiveShadow = true;
  gear.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pivot = new THREE.Object3D();
  const update = (time, wind) => {
    for (let i=0; i<count; i++) {
      pose(pivot,i,time,wind);
      pivot.updateMatrix();
      gear.setMatrixAt(i,pivot.matrix);
    }
    gear.instanceMatrix.needsUpdate = true;
  };
  update(0);
  gear.computeBoundingSphere();
  gear.boundingSphere.radius += travel;
  d.level.addMotion(gear,update);
}

function drums(d) {
  const rotor = new DetailLayer(d.level);
  // The drum turns between the two retaining collars, whose inner faces
  // lie at -1.209 and +1.300 on the shaft.
  rotor.add(new THREE.TubeGeometry(new Winding(),320,0.061,6)
    .scale(0.85,1,1).translate(0.0455,0,0),0x87939d,'metal');
  // The loose drums turn slowly in their fixed bearing housings. A yellow
  // index stripe marks one spoke per flange so it reads past the cable.
  for (const s of sides) for (let k=0;k<10;k++) {
    const a=k*0.2*Math.PI;
    rotor.box(1.763*s,Math.cos(a)*0.687,Math.sin(a)*0.687,0.078,0.45,0.084,k?cold:gold,'metal',0,0,a);
  }
  movingGear(rotor,'keel-mill-drums',millDrums.length,0,(p,i,t)=>{
    const [x,z,rate] = millDrums[i];
    p.position.set(x,2.18,z);
    p.rotation.x = t*rate;
  });
  const yardWire = new THREE.TubeGeometry(new Winding(),220,0.061,4);
  for (const [x,z] of [...millDrums,[-27.5,-9.8],[27.5,9.8],[-24,-15.44],[24,-15.44]]) {
    if (z<17) d.add(yardWire.clone().translate(x,2.18,z),0x87939d,'metal');
    for (const s of sides) {
      const u=x+1.62*s, v=x+2.12*s;
      const ring=(cx,y,cz,r,rr,tint)=>{
        const g=new THREE.TorusGeometry(r,rr,4,r>0.6?24:14);
        d.add(g.rotateY(half).translate(cx,y,cz),tint,tint===gold?'paint':'metal');
      };
      ring(u,2.18,z,0.925,0.087,gold);
      ring(v+0.026*s,2.18,z,0.474,0.033,cold);
      ring(v+0.153*s,2.18,z,0.139,0.018,gold);
      if (z<17) for (let k=0;k<10;k++) {
        const a=k*0.2*Math.PI;
        d.box(u+s*0.143,2.18+Math.cos(a)*0.687,z+Math.sin(a)*0.687,0.078,0.45,0.084,cold,'metal',0,0,a);
      }
      for (const t of sides) {
        const q=z+0.836*t;
        d.box(v,1,q,0.3,1.35,0.21,ink,'paint',0.037);
        d.bolt(v+s*0.15,1.39,q,0.058,cold,s,0,0);
        d.bolt(v+s*0.15,0.56,q,0.058,cold,s,0,0);
      }
      d.box(x+s*1.99,1.89,z,0.32,0.56,1.33,rust,'paint',0.056);
      d.box(x+s*1.99,1.6,z,0.436,0.12,1.48,cold,'metal',0.027);
      const face=z+1.064*s;
      d.pipe([[x-1.85,1.4,face],[x-1.83,0.94,face+0.04*s],[x-1.65,0.62,face+0.08*s],
        [x-1.33,0.69,face+0.06*s],[x-1.29,1.4,face]],0.047,ink,'paint',6,11);
      d.rod([x-1.85,1.28,face],[x-1.85,1.49,face],0.083,gold,'paint',8);
      d.rod([x-1.29,1.28,face],[x-1.29,1.49,face],0.083,cold,'metal',8);
      d.box(x,0.29,face,4.25,0.082,0.063,cold,'metal');
    }
  }
}

function ribs(d) {
  for(const t of sides) for(const s of sides) {
    const z=t*8.5;
    for(const i of [3.6,8.4,13.2,18]) {
      const x=i*s;
      for(const j of sides) {
        const u=x+0.405*j;
        d.box(u,1.97,z,0.16,3.58,1.25,0xd45c40,'paint');
        d.box(u,0.26,z,0.247,0.39,1.35,ink,'paint');
        for(const y of [1,2.34,3.56]) {
          d.box(x+0.51*j,y,z,0.068,0.24,0.47,0x69828d,'paint');
          for(const k of sides)d.bolt(x+0.548*j,y,z+k*0.158,0.057,cold,j,0,0);
        }
      }
      d.box(x,0.18,z,1.34,0.33,1.46,0x414d52,'metal');
      d.box(x,3.82,z,1.02,0.12,1.31,gold);
      d.rod([x+0.42*s,3.83,z],[x+0.42*s,7.52,t*10.38],0.078,ink,'metal',6);
      d.rod([x+0.42*s,7.52,t*10.38],[x+0.42*s,10.76,t*10.88],0.064,ink,'metal',6);
    }
  }
  for(const s of sides) {
    // Suspended cable trays bridge the open rib ends above the shipway.
    for (const i of [3.6,18]) {
      const u=s*i;
      d.box(u,10.89,0,0.89,0.14,18.82,gold);
      for(const t of sides) {
        d.box(u+t*0.49,10.36,0,0.11,0.31,21.77,ink,'metal');
        d.box(u,9.99,t*4,0.72,0.23,1.83,ink);
        d.box(u,9.86,t*4,0.58,0.08,1.66,0xffdf9b,'light');
        d.box(u,10.23,t*4,0.38,0.61,1.26,ink);
        for(const h of [8.37,9.45]) {
          const q=t*(10.38+0.5*(h-7.52)/3.34);
          d.box(u,h,q,0.93,0.184,0.94,cold,'metal');
        }
      }
      for(let j=-3;j<=3;j++)d.box(u,10.01,j*2.83,1.16,0.49,0.144,rust);
    }
  }
}

// Both falls, the sheave and the hook hang from the same boom tip. The
// unloaded blocks swing at sqrt(g/L), with a small downwind deflection.
function suspendedHooks(level, hoists) {
  const d = new DetailLayer(level);
  for (const s of sides) {
    d.rod([0,0,s*0.27],[0,-11,0],0.042,ink,'metal',6);
    d.bolt(0.35*s,-11.12,0,0.13,cold,s,0,0);
    d.box(0,-10.86,s*0.4,0.49,0.085,0.06,ink,'metal');
  }
  d.box(0,-11.12,0,0.61,0.74,0.79,gold,'metal',0.077);
  d.rod([-0.34,-11.12,0],[0.34,-11.12,0],0.255,ink,'metal',12);
  d.rod([0,-11.28,0],[0,-11.73,0],0.102,cold);
  d.pipe([[0,-11.64,0],[0,-11.86,0],[-0.24,-12.1,0],[-0.2,-12.39,0],
    [0.16,-12.4,0],[0.3,-12.11,0]],0.086,gold,'metal',8,17);
  movingGear(d,'keel-hook-blocks',hoists.length,1.6,(p,i,t,wind)=>{
    p.position.copy(hoists[i]);
    const length = p.position.y - 8;
    p.scale.y = length / 11;
    const swing = t * Math.sqrt(9.81 / length) + i*2.1;
    p.rotation.z = 0.044*Math.sin(swing) + 0.003*(wind?.x ?? 0);
    p.rotation.x = 0.017*Math.cos(swing) - 0.003*(wind?.z ?? 0);
  });
}

function serviceDoors(d) {
  for(const s of sides) {
    const x=-3+17*s;
    d.box(x,4.67,22,1.09,0.115,5.91,0x135372,'paint');
    for (const side of sides) {
      const f=x+0.24*side;
      d.box(f,4.32,22,0.38,0.26,5.56,0x959faa,'metal');
      for(const t of sides) {
        const q=22+2.67*t;
        d.box(f,2.12,q,0.36,4.23,0.27,ink,'metal');
        d.box(f,0.81,q,0.42,1.61,0.37,gold,'paint',0.028);
        for(const y of [0.55,1.01,1.47]) d.box(f,y,q,0.435,0.084,0.379,ink);
        d.rod([f,4.27,q],[f+0.52*side,4.6,q],0.065,cold,'metal',8);
        d.box(f,4.13,22+t*1.82,0.12,0.09,0.57,0xffc79d,'light');
      }
      d.pipe([[f,0.1,18.6],[f,4.88,18.6],[f,5.97,18.6],[f,6.23,19.6],[f,6.23,29.7]],0.08,cold,'metal',8,14);
      d.box(f,1.54,18.58,0.28,0.68,0.53,0x5e757f,'metal',0.043);
    }
    for(const z of berthGates) {
      const f=36.2*s;
      d.box(f,4.4,z,0.5,0.32,4.48,ink,'metal');
      d.box(f,4.64,z,1.18,0.116,4.88,0xc3d1d4);
      d.box(f-s*0.23,4.33,z,0.12,0.118,1.31,0xffcd91,'light');
      for(const t of sides) {
        const q=z+t*2.09;
        d.rod([f,3.89,q],[f-0.49*s,4.61,q],0.061,cold,'metal',8);
        d.box(f,1.41,q,0.36,2.8,0.199,ink,'metal');
        d.box(f,1.79,q,0.398,0.17,0.23,gold);
      }
    }
  }
}

// Cable trays, pipe manifolds and inspection platforms share the same four
// finishes as the winches. The dry bay stays open below the crane trolley.
function dockServices(d) {
  const navy=0x1f4252, zinc=0x78858b, enamel=0xac351c;
  for (const s of sides) {
    const x=36.98*s;
    d.rod([x,3.88,-33],[x,3.88,33],0.12,cold,'metal',7);
    for (const z of berthGates) {
      // Frames on the berth side of each doorway and cable drops to a
      // junction box on the outside blast screen.
      const u=33.84*s,screen=screenZ(z);
      // A steel return protects the exposed end. The upper raceway
      // carries the light feed back to the junction box at the return.
      const side=Math.sign(z), end=screen-side*(screenDepth/2-0.22);
      const span=screenDepth/2-0.22-1.95, mid=end+side*span/2;
      d.box(u,2.27,end,0.203,4.22,0.241,navy);
      d.box(u,0.71,mid,0.147,0.207,span,ink);
      d.box(u,3.24,mid,0.137,0.149,span,navy);
      for(const t of sides) {
        const b=mid+t*span*.265;
        d.box(u,3.19,b,0.186,0.394,0.089,ink);
        d.bolt(u+s*.092,3.06,b,.033,cold,s,0,0);
      }
      for(const y of [0.71,1.58,3.24,4.21]) d.bolt(u+s*0.101,y,end,.041,cold,s,0,0);
      d.box(x,4.15,z,0.32,0.58,4.44,navy,'paint');
      d.box(x-s*0.04,3.85,z,0.42,0.07,2.72,0xffddb3,'light');
      for (const t of sides) {
        const q=z+2.05*t;
        d.box(x,1.97,q,0.44,3.94,0.22,navy);
        d.box(x,0.74,q,0.48,1.43,0.32,gold);
        for (const y of [0.53,0.93]) d.box(x,y,q,0.5,0.16,0.34,ink);
        d.box(u,1.95,screen+t*1.95,0.15,3.64,0.16,navy);
        d.box(u,2.99,screen+t*1.17,0.19,0.12,1.52,zinc,'metal');
        d.box(u,0.69,screen+t*1.24,0.13,0.18,1.36,ink);
        d.box(u,0.69,screen+t*1.24,0.17,0.067,1.33,gold);
        d.box(u,1.05,screen+t*1.21,0.13,0.5,0.58,zinc,'metal');
        d.box(u+s*0.075,1.05,screen+t*1.21,0.04,0.39,0.47,ink);
        for(const y of [0.96,1.06,1.16]) d.box(u+s*0.106,y,screen+t*1.21,0.044,0.03,0.45,cold);
        d.box(u,2.48,screen+t*1.7,0.11,1.09,0.085,gold);
      }
      // Daylight and the two ceiling strips already cover the passage.
      d.box(u,2.99,screen,.169,.119,.87,ink);
      d.box(u,0.2,screen,0.14,0.28,screenDepth-0.46,navy);
    }
    // Frame the underpass with overhead service pipes clamped to the deck.
    for (const t of sides) {
      const z=-21+3.67*t;
      for (const offset of [0.5,0.87]) {
        const q=z-t*offset;
        d.rod([0,2.81,q],[10.9*s,2.81,q],0.122,offset>0.6?navy:gold,'metal',8);
        for (const x of [1,4.2,7.1,9.9]) d.box(x*s,2.86,q,0.094,0.39,0.33,cold,'metal');
      }
      for(const x of [4.2,9.9]) {
        const a=x*s;
        d.box(a,0.23,z,1.19,0.42,1.06,ink);
        d.box(a,0.48,z,1.18,0.11,1.05,gold);
        d.box(a,2.81,z,1.29,0.19,1.15,navy);
        d.box(a,1.44,z+t*0.5,0.72,1.21,0.1,navy);
        d.box(a,1.43,z+t*0.568,0.61,1.1,0.06,zinc,'metal');
        d.box(a,1.67,z+t*0.61,0.43,0.34,0.034,ink);
        // Reflective amber target on each end of the pipe guard.
        d.box(a,1.67,z+t*0.631,0.33,0.21,0.024,0xe5a846,'paint');
        for (const y of [1.07,1.16,1.25]) d.box(a,y,z+t*0.606,0.43,0.038,0.066,ink);
        for (const i of sides) {
          d.box(a+0.48*i,1.48,z,0.09,2.13,1.04,cold,'metal');
          d.box(a+0.64*i,2.51,z,0.115,1.02,0.27,navy,'metal',0,0,0,-0.79*i);
        }
      }
    }
    // Insulated lines high on the mill's gable, clear of the end signs.
    const gx=-3+17*s;
    for (const k of [0,1]) {
      const a=gx+s*(0.53+0.46*k);
      const y=6.84+0.59*k;
      d.pipe([[gx,3.51,17+k*0.58],[a,3.85,17+k*0.58],[a,5,17+k*0.58],[a,y-0.48,17+k*0.58],[a,y,18.4],[a,y,25.1],
        [a,y-0.47,26-k*0.58],[a,5,26-k*0.58],[a,3.85,26-k*0.58],[gx,3.51,26-k*0.58]],0.18,k?navy:gold,'metal',8,17);
      for (const z of [19,22,24.5]) d.box(gx+s*0.58,y,z,1.13,0.42,0.105,zinc,'metal');
    }
    for(const z of [15,29]) {
      d.box(gx+s*0.23,4.12,z,0.36,8.1,0.27,navy);
      d.box(gx+s*0.23,1.39,z,0.41,0.44,0.32,gold);
    }
    // Roof fan housings, a communications aerial and paired exhaust flues.
    const tx=-3+11.9*s;
    d.box(tx,8.95,22,5.6,1.63,5.2,navy);
    d.box(tx,9.85,22,5.89,0.23,5.58,0xd8e7eb);
    for(const t of sides) for(let n=0;n<4;n++)
      d.box(tx+t*2.83,8.49+n*0.32,22,0.16,0.18,4.51,zinc,'metal');
    for(const i of [0,1]) {
      const a=tx+i*1.66, h=15+i*1.76;
      d.rod([a,9.9,23],[a,h,23],0.46,zinc,'metal',12);
      for(let y=10.15;y<h;y+=1.56) d.rod([a,y,23],[a,y+0.14,23],0.54,ink,'metal',10);
      d.rod([a,h-0.77,23],[a,h+0.06,23],0.49,enamel,'paint',12);
      d.rod([a,h,23],[a,h+0.32,23],0.52,ink,'metal',12);
    }
    d.rod([tx-1.7,9.6,21],[tx-1.7,18,21],0.1,cold,'metal',6,0.046);
    for(let i=0;i<4;i++) d.box(tx-1.7,15.8+i*0.48,21,3.3-i*0.72,0.08,0.08,ink);
    // Interior bracing and roof lights on the truss edges.
    for (const v of [15.1,28.9]) {
      const a=-3+7.5*s;
      d.box(a,7.43,v,15,0.13,0.22,navy);
      d.box(a,6.4,v,15,0.13,0.22,cold,'metal');
      for (let j=0;j<12;j++) d.box(-3+s*(0.63+j*1.25),6.92,v,0.105,1.5,0.13,zinc,'metal',0,0,0,(j%2?1:-1)*0.89);
      d.box(a,6.27,v,5.13,0.16,0.27,ink);
      d.box(a,6.16,v,4.86,0.09,0.24,0xbce1ff,'light');
    }
  }
}

// The pressed end of a dry box. Ramp out of the weld into each fold
// and back under the lintel. There is only one set of doors on this box.
function blindEnd(d,x,z,a) {
  const g = new THREE.PlaneGeometry(1,1,32,3);
  const p = g.attributes.position;
  for (let i=0;i<p.count;i++) {
    const row=Math.floor(i/33), j=i%33;
    const lobe=[0,.182,.657,.842][j%4]+Math.floor(j/4);
    const rise=(row===0 || row===3 || j%4===0 || j%4===3)?0:.044;
    p.setXYZ(i,-3.026-rise,[2.462,2.408,.193,.148][row],(lobe-4)*.262);
  }
  g.computeVertexNormals();
  g.rotateY(a).translate(x,0,z);
  d.add(g,0x354960,'paint');
}

// Snow drifts into the leeward recess. Keep the lifting eyes and
// windward edge exposed, and bury the perimeter in the steel roof.
function freightSnow(d,x,z,a) {
  const roof=new THREE.PlaneGeometry(6.044,2.415,18,8).rotateX(-half);
  const p=roof.attributes.position;
  for(let i=0;i<p.count;i++) {
    const u=p.getX(i),v=p.getZ(i);
    const edge=Math.min(3.02-Math.abs(u),1.207-Math.abs(v));
    const grain=noise.noise(x+u*1.52,.753,z+v*.93);
    const lee=.049-.017*u+.091*grain+.026*v;
    p.setY(i,2.56+THREE.MathUtils.smoothstep(edge,0,.284)*Math.max(.004,lee+.035));
  }
  roof.computeVertexNormals();
  d.add(roof.rotateY(a).translate(x,0,z),0xd9e7ef,'stone');
}

// The lock rods belong to the shared container shell. A refrigerated
// unit carries machinery at the other end, between the corner posts.
function freight(d,mark) {
  const units=[...freightDecks,...sides.map(yardBox)];
  for(const [index,[x,z,a,,base]] of units.entries()) {
    const c=Math.cos(a), s=Math.sin(a);
    const plate=(u,y,v,w,h,t,color,kind='paint',angle=0)=>{
      d.box(x+u*c+v*s,base+y,z-u*s+v*c,w,h,t,color,kind,0,a,0,angle);
    };
    const label=(key,u,y,v,w,yaw)=>
      mark(key,x+u*c+v*s,base+y,z-u*s+v*c,w,a+yaw);
    const id='unit'+index, dry=base===0;
    // A narrow sealing strip on each leaf. Rod centres and the four
    // corner castings come from the twenty-foot body in Level.container.
    for(const t of sides) {
      plate(3.041,1.299,t*.025,.038,2.341,.034,ink);
      for(const ratio of [.12,.38]) {
        const v=t*2.44*ratio;
        for (const y of [.175,2.421]) plate(3.065,y,v,.096,.097,.134,ink);
        plate(3.112,ratio<.2?1.048:1.158,t*(ratio<.2?.472:.752),.057,.043,.414,cold,'metal');
      }
      for (const y of [.27,.924,1.624,2.316]) plate(3.047,y,1.047*t,.066,.089,.247,ink,'metal');
      const edge=dry?1.239:1.281;
      plate(2.093*t,2.126,edge*t,.869,.446,dry ? .052 : .043,ink);
      label(id,2.093*t,2.126,(edge+(dry ? .028 : .024))*t,.831,t>0?0:Math.PI);
    }
    for(const [y,key] of [[2.083,id],[1.626,dry?'dryMass':'coldMass']]) {
      plate(3.034,y,-.607,.026,.294,.551,ink);
      label(key,3.049,y,-.607,.526,half);
    }
    if (dry) {
      blindEnd(d,x,z,a);
      freightSnow(d,x,z,a);
      plate(-3.069,2.046,.481,.027,.453,.882,ink);
      label(id,-3.085,2.046,.481,.838,-half);
      // Paired fork pockets belong in the bottom side rails. Passive
      // vent hoods sit under the top rail, away from the stencil.
      for(const t of sides) {
        for(const q of sides) {
          plate(q*1.026,.109,t*1.228,.371,.131,.038,0x0c161b,'metal');
          plate(q*2.756,2.42,t*1.241,.326,.065,.039,gold);
        }
        plate(-2.472*t,2.243,1.244*t,.368,.195,.071,cold,'metal');
        for(const y of [2.192,2.251]) plate(-2.472*t,y,t*1.285,.309,.022,.023,ink);
        // The edge of each sill retains the last wind-blown snow.
        snowBank(d,-2.81,2.81,.318,.127,x+1.232*s*t,z+1.232*c*t,0,a+(t>0?0:Math.PI));
      }
      continue;
    }
    const tint=z<0?0x596875:x<0?0x527489:0xb7482f;
    if(z<0) {
      // The reefer is borne on two runners on the graded ice pier.
      // Corner shoes sit directly under the lower castings.
      for(const t of sides) {
        plate(0,.079,t*1.209,6.341,.122,.217,0x433d36);
        for(const k of sides) {
          plate(k*2.938,.126,t*1.248,.229,.208,.241,0x31383b);
          plate(k*2.938,.155,t*1.387,.139,.112,.052,0xcd823a);
        }
      }
    }
    plate(0,2.60,0,6.12,0.088,2.52,0xd0e4eb,'stone');
    // Present the company mark to the working side of each platform.
    const side=z<0?1:-1;
    for (const t of sides) {
      plate(0,1.3,t*1.224,5.89,2.26,0.044,tint);
      for(let i=-8;i<=8;i++)
        plate(i*.331,1.3,t*1.248,.051,2.23,.031,tint);
      for(const y of [0.18,2.42]) {
        plate(0,y,t*1.254,5.94,0.11,0.076,cold,'metal');
        for(const k of sides) plate(k*2.49,y,t*1.299,0.63,0.084,0.028,gold);
      }
    }
    plate(-1.95,1.833,1.272*side,1.188,.836,.036,ink);
    for(const t of sides) {
      for(const y of [1.712,1.962])
        plate(-1.95+.238*t,y,1.299*side,.518,.089,.028,y<1.8?gold:0xe2f2e9,'paint',-t*.51);
      // Access leaves flank a slatted air condenser. The lower tray
      // houses the compressor and a disconnected lead for transport.
      plate(-3.081,1.568,.736*t,.125,1.102,.522,cold);
      plate(-3.154,1.547,.736*t,.044,.127,.197,ink);
    }
    plate(-3.07,2.261,0,.115,.328,2.024,cold);
    plate(-3.058,1.558,0,.096,1.16,1.043,ink);
    for(let i=0;i<9;i++) plate(-3.125,1.093+.113*i,0,.065,.052,.916,cold);
    plate(-3.091,.499,0,.151,.663,2.011,cold);
    plate(-3.07,.859,0,.11,.079,1.813,ink);
    plate(-3.103,.898,.574,.078,.106,.186,rust);
  }
}

// Ship-to-shore gantries on the far quay. The lattice, cabin,
// counterweight and falls are readable against the sky without individual
// fasteners or a second LOD. All suspended parts remain beyond the boundary.
function distantCranes(d) {
  const navy=0x304357,ochre=0xe09128,ox=0xbb4425;
  const cranes=[[49,15,19,half],[21,-45,22,0],[-12,46,18,Math.PI]];
  for(const [x,z,h,angle] of cranes) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const point=(u,y,v=0)=>[x+u*c+v*s,y,z-u*s+v*c];
    const beam=(a,b,w,color)=>d.rod(point(...a),point(...b),w,color,'paint',4);
    const box=(u,y,v,w,t,b,color,kind)=>d.box(...point(u,y,v),w,t,b,color,kind,0,angle);
    for(const t of sides) {
      for(const v of sides) beam([4.3*t,0,2.56*v],[1.64*t,h,1.11*v],0.56,navy);
      beam([3.6*t,7],[1.8*-t,h],0.22,navy);
      beam([1.75*t,h],[0,h+6.2],0.38,ox);
      beam([0,h+6.14],[t>0?13:-6,h+0.61],0.082,navy);
    }
    box(0,h-1,0,6.3,1.1,4.38,navy);
    box(3.7,h-0.54,0,22.6,0.37,1.83,ochre);
    box(3.7,h+0.74,0,22.6,0.22,1.24,ox);
    box(-5.3,h-1.03,0,4.18,2.38,3.49,navy);
    for(let k=0;k<16;k++) {
      const a=-7.5+k*1.4, top=k%2===0;
      beam([a,h+(top?0.72:-0.52)],[a+1.4,h+(top?-0.52:0.72)],0.14,ochre);
    }
    // Service walk, window mullions and bracing above the trolley.
    for(const t of sides) {
      box(3.7,h+0.79,t*0.89,22.6,0.14,0.15,ochre);
      box(3.7,h+1.72,t*0.89,22.6,0.065,0.065,ochre);
      for(let i=0;i<12;i++) box(i*2-7.3,h+1.21,t*0.89,0.084,1.05,0.084,ochre);
      beam([t*2.69,h-6,1.51],[0,h-1,1.12],0.18,navy);
      beam([t*2.69,h-6,1.51],[0,h-1,-1.12],0.18,navy);
      box(-5.3,h-0.71,1.77*t,4.09,1.27,0.08,0x648392);
      for(let j=-2;j<=2;j++) box(-5.3+0.95*j,h-0.71,1.82*t,0.088,1.33,0.099,navy);
      box(-5.3,h-1.57,t*1.91,4.48,0.18,0.57,ochre);
    }
    box(-5.3,h+1.19,0,3.14,2.4,2.35,0x98acb8);
    box(-5.3,h+1.61,0,3.21,0.92,2.41,navy);
    for(const u of [-6.41,-4.28]) beam([u,h+2.33],[u,h+4.35],0.061,navy);
    box(3.77,h-1.59,0,2.47,2.07,2.37,ox);
    box(3.77,h-1.44,0,2.56,1.03,2.45,navy);
    box(3.77,h-0.92,0,2.64,0.12,2.51,0xd9edf4);
    box(0,h+6.25,0,0.38,0.31,0.39,0xfe7354,'light');
  }
  const trolley=new DetailLayer(d.level);
  trolley.box(0,-0.98,0,2.41,0.67,2.29,navy,'metal');
  for(const t of sides) trolley.rod([t*0.79,-1.2,0],[t*0.33,-5.16,0],0.066,ink,'metal',4);
  trolley.box(0,-5.43,0,1.29,0.84,0.89,ochre,'metal');
  // Crawl between the operator's cab and the end stop. The wire falls
  // move with the carriage and stay vertical on the controlled traverse.
  movingGear(trolley,'keel-quay-trolleys',cranes.length,6.4,(p,i,t)=>{
    const crane=cranes[i];
    const u=10.1+3.2*Math.sin(t*(0.28+0.04*i)+i*2.4);
    p.rotation.y=crane[3];
    p.position.set(crane[0]+u*Math.cos(crane[3]),crane[2],crane[1]-u*Math.sin(crane[3]));
  });
}

export function dressKeel(level,hoists,plate) {
  const d=new DetailLayer(level);
  glacier(d);
  winterYard(d,plate);
  footpaths(d);
  drums(d);
  ribs(d);
  suspendedHooks(level,hoists);
  serviceDoors(d);
  dockServices(d);
  freight(d,plate);
  distantCranes(d);
  d.finish();
}

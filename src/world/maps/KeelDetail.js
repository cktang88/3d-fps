import * as THREE from 'three';
import { berthGates, freightDecks, iceSpur, millDrums, reeferShelf, screenDepth, screenZ, yardBox } from './KeelLanes.js';
import { pressureCut, pressureShelf } from './KeelIce.js';
import { drySideProfile } from '../ContainerSkin.js';
import { winterYard } from './KeelShipyard.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { DetailLayer, combineDetail, detailMaterial } from '../DetailLayer.js';

const half = Math.PI / 2, sides = [-1,1];
const cold = 0xa4b7c1, rust = 0xad4130, ink = 0x22313a, gold = 0xffb336;
const noise = new ImprovedNoise();

// One continuous fjord skyline with a low opening to the east. The
// highest shoulders are back across the inlet, away from the quays.
// A shared ring keeps normals continuous across the southward seam.
export function fjord(level,snow) {
  const g=new THREE.BufferGeometry(), p=[], index=[];
  // Spend more samples around the rim where it meets the sky.
  // The radial slope still fits the same 18,432 triangles.
  const n=768, rows=12, smooth=THREE.MathUtils.smoothstep;
  for(let i=0;i<n;i++) {
    const a=Math.PI*2*i/n, u=Math.sin(a), v=-Math.cos(a);
    // Keep the highest outcrops either side of the north saddle.
    // The range varies separately from the relief along the skyline.
    const ridge=noise.noise(u*3,8.16,v*3);
    const cap=noise.noise(u*9,5.41,v*9);
    const north=smooth(-v,.14,.87);
    const saddle=smooth(Math.abs(u+.104),.06,.37);
    const crest=noise.noise(u*26,19.1,v*26);
    const rise=41+10*Math.sin(2*a-.4)+22*ridge+6*cap+3.4*crest
      +north*(29+30*saddle)-13*smooth(u,.56,.96);
    const distance=201+31*noise.noise(u*4,6.3,v*4)+12*cap;
    for(let j=0;j<=rows;j++) {
      const f=j/rows;
      const r=91+(distance-91)*f;
      const x=u*r, z=v*r;
      const spur=noise.noise(x*.028,7.6,z*.028);
      const cut=noise.noise(x*.126,4.3,z*.126);
      const foot=smooth(f,0,.36);
      const shoulder=smooth(f,.49+.14*spur,.75);
      const ridgeSlope=.45*smooth(f,.08,1.29)+.29*shoulder+.38*f**4;
      const fall=Math.abs(noise.noise(u*38+1.6*f,v*43+.8*f,8.7));
      const crestLine=noise.noise(x*.32,4.61,z*.27);
      const y=-1.85+rise*ridgeSlope+foot*(8.2*spur+1.45*cut-4.9*fall)+.47*crestLine*f**4;
      p.push(x,y,z);
      if(j===rows) continue;
      const lo=i*(rows+1)+j, hi=(i+1)%n*(rows+1)+j;
      index.push(lo,hi,lo+1, hi,hi+1,lo+1);
    }
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Give the renderer separate bounds for each sector. Share the
  // exact end positions and normals, including the closing sector.
  const span=n/32, stride=(rows+1)*3;
  for(let i=0;i<n;i+=span) {
    const part=new THREE.PlaneGeometry(1,1,rows,span);
    for(const name of ['position','normal']) {
      const source=g.attributes[name].array, dest=part.attributes[name].array;
      const last=(i+span)%n;
      dest.set(source.subarray(i*stride,(i+span)*stride));
      dest.set(source.subarray(last*stride,(last+1)*stride),span*stride);
    }
    level.mesh(snow,part,{worldUV:9,cast:false});
  }
}

// The upper cut does not cast into the sun shadow map. Estimate local
// sky obstruction before dividing the grid so the banks share a horizon.
// Each of eight directions keeps its highest nearby obstruction at one,
// two or four grid steps. Squared sine weights a Lambertian hemisphere.
function shadeCut(g, nx, ny) {
  const {position:p, normal:n, color:c} = g.attributes;
  const stride = nx+1;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if(y<=7.5) continue;
    const col=i%stride, row=Math.floor(i/stride);
    const a=n.getX(i), b=n.getY(i), d=n.getZ(i);
    let cover=0;
    for(let du=-1;du<=1;du++) for(let dv=-1;dv<=1;dv++) {
      if(!du && !dv) continue;
      let horizon=0;
      for(let j=1;j<=4;j*=2) {
        const u=col+j*du, v=row+j*dv;
        if(u<0 || u>nx || v<0 || v>ny) break;
        const k=v*stride+u;
        const dx=p.getX(k)-x, dy=p.getY(k)-y, dz=p.getZ(k)-z;
        const h=dx*a+dy*b+dz*d;
        if(h<=0) continue;
        const r2=dx*dx+dy*dy+dz*dz;
        horizon=Math.max(horizon,h*h/(r2*(1+.52*r2)));
      }
      cover+=horizon;
    }
    // Red already carries the depth of the fracture. Preserve the lower
    // ice and ease into the same height interval as the rock finish.
    const rock=THREE.MathUtils.smoothstep(y,7.5,9.4);
    const light=1-rock*Math.min(.69,.27*cover);
    const red=Math.min(c.getX(i),.89-.13*rock);
    const tint=Math.sqrt(light);
    c.setXYZ(i,red*light,c.getY(i)*tint,c.getZ(i)*tint);
  }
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

// Striated ice at the foot of the cut. Follow the lower wall
// at shoulder height, then let each fractured slab lean out independently.
// The last two rows carry the crust back over the edge into the ice.
function iceCrust(d,x,z,w,h,depth,yaw,edges) {
  const corners=[[-1,1],[1,1],[1,-1],[-1,-1]];
  const slate=new THREE.Color(0x1c5773), frost=new THREE.Color(0xebf8ff);
  const tint=new THREE.Color(), ledge=Math.abs(x)>0 && Math.abs(x)<20;
  const spur=x===iceSpur[0], pier=ledge && Math.abs(x)<11;
  const section=[0,0.044,0.127,0.29,0.5,0.71,0.873,0.956,1];
  const shoulder=spur ? {} : null;
  for (const edge of edges) {
    const i='FRBL'.indexOf(edge);
    const [a,b]=corners[i], [c,e]=corners[(i+1)%4];
    const length=a===c ? depth : w;
    const apron=ledge && edge==='F';
    const rows=spur ? 18 : pier ? 11 : ledge ? 8 : 10;
    const cuts=Math.max(1,Math.round(length/(apron ? 1.34 : ledge ? 2.5 : 1.94))), n=cuts*8;
    // Omit the buried portion of the shared faces between the spur,
    // refrigerated freight decks and the two lower machine shelves.
    const end=edge==='L' || edge==='R';
    const first=end && spur ? 6 : pier && end && x*a>0 ? 5 : 0;
    const g=new THREE.PlaneGeometry(1,1,n,rows+2-first), p=g.attributes.position;
    const colors=[];
    for (let j=rows+2;j>=first;j--) {
      // Triple the subdivisions above the buried base only.
      const f=spur ? Math.min(j/10,.60+(j-6)/30,1) : Math.min(j/rows,1);
      // Give adjacent fractures independent widths and inclinations. A
      // few die away just above the ground, where the flow closes them.
      const seam=m=>m===0 || m===cuts ? m : m+THREE.MathUtils.clamp(
        0.31*Math.sin(3.86*m+x)+(f-0.5)*0.86*Math.cos(4.51*m+z),-0.421,0.421);
      for (let k=0;k<=n;k++) {
        // Concentrate columns near the joints, where the ice splinters.
        const block=Math.min(cuts-1,Math.floor(k/8));
        const r=k-8*block;
        const t=spur && end ? k/n : THREE.MathUtils.lerp(seam(block),seam(block+1),section[r])/cuts;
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
        // The load beds are levelled. A wind-packed lip curls back
        // from the cut beneath the support skids. At the central cut
        // a single shoulder sits between the two condenser aisles.
        const flank=apron ? 1-THREE.MathUtils.smoothstep(Math.abs(u),.7,1) : 0;
        // Sweep the ends below the door swing and the compressor sills.
        // Windrows stand proud of the front edge, dropping away before
        // the narrow path on the level load bed. Leave both ends clear.
        const drift=.056+.021*chip+flank*Math.max(0,.115+.26*ridges+.118*chip+.105*tooth);
        const crown=pier ? drift : ledge ? .059+.15*crest
          : spur ? .227+.19*ridges+.138*chip : Math.max(-.03,crest);
        let y=f*(h+crown)-.043;
        const vein=noise.noise(px*0.22,2.31*y+0.41*ridges,pz*0.39);
        const reach=THREE.MathUtils.smoothstep(y,z<-31 ? 3.08 : 2.02,h-0.36);
        const anchor=z<-31 ? 0.069 : 0.119;
        const foot=0.086*(1-THREE.MathUtils.smoothstep(y,0,0.82));
        const shoulder=reach*(ledge ? .34+.28*flank : 1);
        let bulge=anchor+foot+shoulder*(.34+.29*ridges)
          +(.09+.28*shoulder)*(chip+.57*vein-.82*split)+.41*shoulder*lean*tooth;
        // Snow banks against the lip, then eases towards the cleared
        // bed above. Keep the inner sides clear of the compressor panels.
        const bank=pier || spur ? THREE.MathUtils.smoothstep(y,h-2.08,h-.66) : 0;
        const taper=1-THREE.MathUtils.smoothstep(y,h-.71,h+.08);
        const snow=.151+.123*ridges+.07*chip+taper*(.227+.39*flank+.116*vein)
          +(.09*tooth-.074*split+.086*chip)*(flank+(spur ? 1-Math.abs(u) : 0));
        bulge=THREE.MathUtils.lerp(bulge,snow,bank);
        // Keep the valleys in front of the positive Z deflection of
        // iceFoot. Ease into the limit so the faults retain their shape.
        if (v===1) {
          const clearance=0.048+0.145*THREE.MathUtils.smoothstep(y,1.9,4);
          bulge=0.5*(bulge+clearance+Math.hypot(bulge-clearance,0.042));
        }
        if (j>rows) {
          bulge=j===rows+1 ? -.16 : -.48;
          y=j===rows+1 ? h+(pier ? .045 : Math.max(.11,crown+.03)) : h-.13;
        }
        // Both sides of the central cut run into the rear bank.
        // Folding those ends inward would leave an inverted crease.
        if (!spur && ((k===0 && !edges.includes('FRBL'[(i+3)%4])) ||
            (k===n && !edges.includes('FRBL'[(i+1)%4])))) {
          bulge=j>rows ? -0.19*(j-rows+1) : -0.18;
          y=Math.min(y,h-0.1);
        }
        // Both faces use the same sample at a corner. Roll the lip
        // inward on both axes to leave no visible edge on the return.
        const dx=u*(a===c ? 1 : Math.abs(u)**5);
        const dz=v*(b===e ? 1 : spur ? Math.max(0,v)**2 : Math.abs(v)**5);
        const recess=spur ? THREE.MathUtils.smoothstep(y,4.42,5.61) : 0;
        let lateral=bulge;
        if (recess>0 && j<=rows) {
          // The two aisles were trimmed level for the condenser grilles.
          // Compact layers stand out after melt. Keep the loose edge of
          // the last pass against the deck and round the frozen shoulder.
          const bands=noise.noise(pz*.68,3.36*y+.8*ridges,2.61*u);
          const snowLine=1-THREE.MathUtils.smoothstep(y,5.71,5.91+.121*ridges);
          const bed=THREE.MathUtils.clamp(.024+.037*bands+.019*chip+.023*snowLine,.006,.052);
          if (v>.81) bulge=Math.max(.234,bulge);
          if (j===rows) y=Math.max(y,h+.06);
          lateral=THREE.MathUtils.lerp(bulge,bed,recess);
        }
        p.setXYZ(k+(rows+2-j)*(n+1),px+lateral*dx,y,pz+bulge*dz);
        const shade=.5+.28*f+.45*vein+.54*chip-.42*split+(j>=rows ? .24 : 0);
        const packed=.85+.18*ridges+.14*chip+.11*vein-.24*split*(1-.8*Math.abs(u)**4);
        const tone=THREE.MathUtils.lerp(shade,packed,bank);
        tint.copy(slate).lerp(frost,THREE.MathUtils.clamp(tone,0,1));
        colors.push(tint.r,tint.g,tint.b);
      }
    }
    if (yaw) g.translate(-x,0,-z).rotateY(yaw).translate(x,0,z);
    if (spur) pressureCut(p);
    if (pier) pressureShelf(p,Math.sign(x));
    g.computeVertexNormals();
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    if (spur) shoulder[edge]=g;
    d.add(g,0xffffff,'stone');
  }
  if (spur) {
    // The two bends share positions. Blend their matching normals
    // before batching to keep a hard line out of the wind-blown lip.
    const front=shoulder.F.attributes.normal;
    const width=shoulder.F.parameters.widthSegments;
    const v=new THREE.Vector3(), other=v.clone();
    for (const side of [shoulder.L,shoulder.R]) {
      const normal=side.attributes.normal, left=side===shoulder.L;
      const { widthSegments:n, heightSegments:rows }=side.parameters;
      for (let row=0;row<=rows;row++) {
        const a=row*(width+1)+(left ? 0 : width), b=row*(n+1)+(left ? n : 0);
        v.fromBufferAttribute(front,a).add(other.fromBufferAttribute(normal,b)).normalize();
        front.setXYZ(a,v.x,v.y,v.z);
        normal.setXYZ(b,v.x,v.y,v.z);
      }
    }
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

function* glacier(d) {
  // Folded strata run across vertical runoff near the foot of the ice cliff.
  // Keep the base within the plinth. Let the ice overhang only above the walk
  // and fade the overhang beside the two higher, accessible shelves.
  const low = new THREE.Color(0x145675), high = new THREE.Color(0xf2f9fc);
  const col = new THREE.Color();
  iceCrust(d,...iceSpur);
  yield;
  snowBank(d,-3.32,3.32,0.82,0.63,0,-28.2,0,0);
  // Only the west shelf has a bare end, where the iceway turns
  // by the guarded lamp. The other sides all meet solid ice.
  iceCrust(d,-16,-28.56,10,4.56,3.58,0,'L');
  snowBank(d,-1.87,1.82,0.8,0.51,-21,-28.56,0,-half);
  for(const s of sides) {
    yield;
    iceCrust(d,...reeferShelf(s));
    frostShelf(d,s);
    yield;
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
      // lip into a short horizontal return below the wind slab.
      const lower=.39+.097*slab+.089*(t-.5)*fault;
      const upper=.71+.074*fault-.101*(t-.5)*slab;
      const chip=noise.noise(sampleX*1.84,.91,s*3.47);
      const rise=Math.max(10,baseRise+2.34*ridge+.68*fault+.75*slab*(t-.5)-.89*split+.51*chip);
      // A wind slab follows two shoulders above the 12.2 m perimeter.
      // Retain the cut at player height and compress the higher ledges
      // into the remaining space without reversing their order.
      const drift=noise.noise(sampleX*.047+s*16.7,4.81,3.04);
      const brow=1-THREE.MathUtils.smoothstep(Math.abs(sampleX-18*s+3*ridge),2.8,10);
      const shoulderRise=1-THREE.MathUtils.smoothstep(Math.abs(sampleX+13*s+2.3*drift),2.3,14);
      const chute=noise.noise(sampleX*.32,2.44,s*4.1);
      const saddle=THREE.MathUtils.smoothstep(Math.abs(chute),.06,.37);
      const crown=Math.max(12.57,13.02+1.67*brow+2.5*shoulderRise+.98*drift+.64*ridge+.24*chip
        +.47*chute-.23*(1-saddle));
      // The natural joint heights below the rock vary by more than
      // a metre. Run a continuous bed through the upper faces so their
      // triangles no longer shear a full course at every ice joint.
      const ledge=10.94+.36*ridge+.22*drift;
      let y;
      if (f>=second) {
        y=THREE.MathUtils.lerp(ledge,crown,(f-second)/(1-second));
      } else {
        const h=f<=first ? f*lower/first
          : lower+.016+(upper-lower-.016)*(f-first-lipWidth)/(second-first-lipWidth);
        y=2.64+h*rise;
        if (f>first+lipWidth && y>7.5) {
          const start=Math.max(7.5,2.64+(lower+.016)*rise);
          const progress=(y-start)/(2.64+upper*rise-start);
          y=THREE.MathUtils.lerp(start,ledge,progress);
        }
      }
      // Lean each joint by elevation so adjacent strips cannot fold.
      const x=columnAt((y-2.64)/baseRise);
      const melt=noise.noise(x*1.74,y*1.13,s*1.24);
      const strat=noise.noise(x*.24,y*2.12+ridge,s*1.78);
      const shelf=s<0 ? 1-THREE.MathUtils.smoothstep(Math.abs(Math.abs(x)-16),5,7) : 0;
      const room=THREE.MathUtils.clamp((y-3.16-4.08*shelf)/(1.18+.41*slab+.74*chip),0,1);
      // Narrow splinters cross the ledges. Break the snow line where
      // two neighbouring faces are sheared almost flush with each other.
      const tier=f<=first ? 1.39 : f<=second ? .92+.29*slab : .49-.22*fault;
      const depth=tier+.19*slab+.36*(t-.5)*fault+.57*melt+.27*strat-.44*Math.abs(chip);
      const top=THREE.MathUtils.smoothstep(y,7.5,crown);
      // Steep rock crosses the vertical joints. Above the cut the
      // exposed ledges break into oblique gullies and snow pockets.
      const bed=noise.noise(x*.24+y*.18,y*.36+ridge*.31,s*6.14);
      const fill=THREE.MathUtils.smoothstep(y,7.5,9.37);
      const gully=1-THREE.MathUtils.smoothstep(Math.abs(bed),.058,.24);
      const bedding=y+.064*x*s+.28*chip+.63*ridge;
      const lip=1-THREE.MathUtils.smoothstep(Math.abs(bedding-10.94),.12,.69);
      const rock=.71+.42*bed+.38*melt+.18*strat+.24*chip-.46*gully+.36*lip;
      const toe=THREE.MathUtils.clamp(THREE.MathUtils.lerp(depth*(1-.94*split),rock,fill),.025,1.66);
      const cap=.51+.4*drift+.32*ridge+.23*melt+.14*chip+.17*chute;
      let z=33.42-room*THREE.MathUtils.lerp(toe,cap,top*top);
      // The lee face turns back over the cut. Its return continues
      // behind the perimeter without crossing the crest.
      if (row===-1) {
        z=34.04+.12*ridge;
        y+=.31+.14*chip;
      } else if (row===-2) {
        z=35.84+.14*chip;
        y-=.38+.21*drift;
      }
      pos.setXYZ(i,-x*s,y,s*z);
      const lipFace=f===first+lipWidth || f===second+lipWidth;
      const tone=THREE.MathUtils.lerp(.51+.45*melt+.36*strat+.08*fault+(lipFace ? .23 : 0)-.57*split*(1-fill)-.21*gully*fill,
        .91+.17*strat+.23*melt+.075*chip,top);
      col.copy(low).lerp(high,THREE.MathUtils.clamp(tone,0,1));
      colors.push(col.r,col.g,col.b);
    }
    g.computeVertexNormals();
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    shadeCut(g,nx,ny+2);
    cliffStrips(d,g,nx,ny+2);
    yield;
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

// A single tight winding of 52 mm cable. Adjacent turns meet over
// the barrel. Only the outer arc is visible, so a swept ribbon supplies
// the highlight and both flanks without hidden faces inside the drum.
function winding() {
  const turns=54, pitch=2.808/turns, steps=turns*22;
  const g=new THREE.PlaneGeometry(1,1,steps,2), p=g.attributes.position;
  for(let i=0;i<=steps;i++) {
    const u=i/steps, angle=u*turns*Math.PI*2, x=(u-.5)*2.808;
    for (let k=0;k<3;k++) {
      const r=k===1?.731:.705;
      p.setXYZ(i+k*(steps+1),x+(.5-.5*k)*pitch,r*Math.cos(angle),r*Math.sin(angle));
    }
  }
  g.computeVertexNormals();
  return g;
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
  const wire=winding();
  rotor.add(wire.clone(),0x68747a,'metal');
  // The loose drums turn slowly in their fixed bearing housings. A yellow
  // index stripe marks one spoke per flange so it reads past the cable.
  for (const s of sides) for (let k=0;k<10;k++) {
    const a=k*0.2*Math.PI;
    rotor.box(1.658*s,Math.cos(a)*.687,Math.sin(a)*.687,.022,.432,.041,k?cold:gold,'metal',0,0,a);
  }
  movingGear(rotor,'keel-mill-drums',millDrums.length,0,(p,i,t)=>{
    const [x,z,rate] = millDrums[i];
    p.position.set(x,2.18,z);
    p.rotation.x = t*rate;
  });
  for (const [x,z] of [...millDrums,[-27.5,-9.8],[27.5,9.8],[-24,-15.44],[24,-15.44]]) {
    if (z<17) d.level.mesh('cable',wire.clone().translate(x,2.18,z),{worldUV:1,cast:false});
    for (const s of sides) {
      const u=x+1.6*s, v=x+2.12*s;
      const ring=(cx,y,cz,r,rr,tint)=>{
        const g=new THREE.TorusGeometry(r,rr,4,r>0.6?24:14);
        d.add(g.rotateY(half).translate(cx,y,cz),tint,tint===gold?'paint':'metal');
      };
      ring(u,2.18,z,.941,.021,gold);
      ring(v+.008*s,2.18,z,.474,.016,cold);
      ring(v+0.153*s,2.18,z,0.139,0.018,gold);
      if (z<17) for (let k=0;k<10;k++) {
        const a=k*0.2*Math.PI;
        d.box(u+s*.058,2.18+Math.cos(a)*.687,z+Math.sin(a)*.687,.022,.432,.041,cold,'metal',0,0,a);
      }
      for (const t of sides) {
        const q=z+0.836*t;
        d.box(v,1,q,.284,1.338,.126,ink,'paint',.014);
        d.bolt(v+s*.141,1.39,q,.021,cold,s,0,0);
        d.bolt(v+s*.141,.56,q,.021,cold,s,0,0);
      }
      d.box(x+s*1.99,1.89,z,0.32,0.56,1.33,rust,'paint',0.056);
      d.box(x+s*1.99,1.6,z,0.436,0.12,1.48,cold,'metal',0.027);
      const face=z+1.021*s;
      d.pipe([[x-1.85,1.4,face],[x-1.83,0.94,face+0.04*s],[x-1.65,0.62,face+0.08*s],
        [x-1.33,0.69,face+0.06*s],[x-1.29,1.4,face]],.018,ink,'paint',6,11);
      d.rod([x-1.85,1.28,face],[x-1.85,1.49,face],.032,gold,'paint',8);
      d.rod([x-1.29,1.28,face],[x-1.29,1.49,face],.032,cold,'metal',8);
      d.box(x,.29,z+1.011*s,4.25,.024,.032,cold,'metal');
    }
  }
}

function ribs(d) {
  for(const t of sides) for(const s of sides) {
    const z=t*8.5;
    for(const i of [3.6,8.4,13.2,18]) {
      const x=i*s;
      for(const j of sides) {
        const u=x+.456*j;
        d.box(u,1.966,z,.031,3.58,1.16,0xb95940,'paint');
        d.box(u,.178,z,.094,.273,1.239,ink,'paint');
        for(const y of [1,3.55]) {
          d.box(x+.483*j,y,z,.028,.127,.358,0x68767c,'paint');
          for(const k of sides)d.bolt(x+.495*j,y,z+k*.116,.017,cold,j,0,0);
        }
      }
      d.box(x,.084,z,1.256,.152,1.384,0x414d52,'metal');
      d.box(x,3.81,z,.979,.039,1.165,cold);
    }
  }
  for(const s of sides) {
    // Suspended cable trays bridge the open rib ends above the shipway.
    for (const i of [3.6,18]) {
      const u=s*i;
      for(const t of sides) {
        d.box(u+t*.199,10.345,0,.015,.214,21.77,ink,'metal');
        d.box(u,10.101,t*4,.326,.127,1.304,ink);
        d.box(u,10.03,t*4,.226,.037,1.19,0xffdf9b,'light');
        d.box(u,10.18,t*4,.149,.099,.68,ink);
        for(const h of [8.37,9.45]) {
          const q=t*(10.38+0.5*(h-7.52)/3.34);
          d.box(u,h,q,.455,.023,.722,cold,'metal');
        }
      }
      for(let j=-3;j<=3;j++)d.box(u,10.323,j*2.83,.437,.214,.037,rust);
    }
  }
}

// Both falls, the sheave and the hook hang from the same boom tip. The
// unloaded blocks swing at sqrt(g/L), with a small downwind deflection.
function suspendedHooks(level, hoists) {
  const d = new DetailLayer(level);
  for (const s of sides) {
    d.rod([0,0,s*0.27],[0,-11,0],.014,ink,'metal',6);
    d.bolt(.211*s,-11.12,0,.063,cold,s,0,0);
    d.box(0,-10.92,s*.264,.344,.041,.034,ink,'metal');
  }
  d.box(0,-11.12,0,.386,.557,.532,gold,'metal',.038);
  d.rod([-.217,-11.12,0],[.217,-11.12,0],.176,ink,'metal',12);
  d.rod([0,-11.28,0],[0,-11.614,0],.066,cold);
  d.pipe([[0,-11.581,0],[0,-11.727,0],[-.152,-11.884,0],[-.128,-12.069,0],
    [.103,-12.077,0],[.194,-11.89,0]],.049,gold,'metal',8,17);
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
    d.box(x,4.67,22,.944,.043,5.647,0x135372,'paint');
    for (const side of sides) {
      const f=x+0.24*side;
      d.box(f,4.282,22,.204,.173,5.47,0x959faa,'metal');
      for(const t of sides) {
        const q=22+2.67*t;
        d.box(f,2.117,q,.164,4.221,.157,ink,'metal');
        d.box(f,.517,q,.209,1.027,.197,0x5f6664,'paint',.014);
        d.box(f,.946,q,.216,.068,.201,gold);
        d.rod([f,4.284,q],[f+.21*side,4.66,q],.021,cold,'metal',8);
      }
      d.pipe([[f,0.1,18.6],[f,4.88,18.6],[f,5.97,18.6],[f,6.23,19.6],[f,6.23,29.7]],.023,cold,'metal',8,14);
      d.box(f,1.54,18.58,.132,.376,.229,0x5e757f,'metal',.013);
    }
    for(const z of berthGates) {
      const f=36.2*s;
      d.box(f,4.362,z,.329,.164,4.345,ink,'metal');
      d.box(f,4.49,z,1.073,.052,4.523,0xc3d1d4);
      for(const t of sides) {
        const q=z+t*2.09;
        d.rod([f,3.89,q],[f-.457*s,4.481,q],.023,cold,'metal',8);
        d.box(f,2.143,q,.238,4.276,.136,ink,'metal');
        d.box(f,1.163,q,.248,.069,.151,gold);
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
        d.bolt(u+s*.092,3.06,b,.011,cold,s,0,0);
      }
      for(const y of [0.71,1.58,3.24,4.21]) d.bolt(u+s*0.101,y,end,.016,cold,s,0,0);
      d.box(x,4.303,z,.207,.204,4.217,navy,'paint');
      d.box(x+s*.092,4.216,z,.101,.026,4.265,zinc,'metal');
      for (const t of sides) {
        const q=z+2.05*t;
        d.box(x,2.113,q,.212,4.227,.138,navy);
        d.box(x,.543,q,.254,1.081,.184,ink);
        d.box(x,.991,q,.262,.064,.192,0xbe8634);
        d.box(u,1.95,screen+t*1.95,0.15,3.64,0.16,navy);
        d.box(u,2.99,screen+t*1.17,0.19,0.12,1.52,zinc,'metal');
        d.box(u,0.69,screen+t*1.24,0.13,0.18,1.36,ink);
        d.box(u,1.05,screen+t*1.21,0.13,0.5,0.58,zinc,'metal');
        d.box(u+s*0.075,1.05,screen+t*1.21,0.04,0.39,0.47,ink);
        for(const y of [0.96,1.06,1.16]) d.box(u+s*0.106,y,screen+t*1.21,0.044,0.03,0.45,cold);
        d.box(u,2.48,screen+t*1.7,.088,1.09,.033,ink);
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
        d.rod([0,2.81,q],[10.9*s,2.81,q],offset>.6?.046:.059,offset>.6?navy:zinc,'metal',8);
        for (const x of [1,4.2,7.1,9.9]) {
          d.box(x*s,2.931,q,.013,.158,.013,cold,'metal');
          d.rod([x*s-.012,2.81,q],[x*s+.012,2.81,q],offset>.6?.054:.067,ink,'metal',8);
        }
      }
      for(const x of [4.2,9.9]) {
        const a=x*s;
        d.box(a,.129,z,1.146,.26,1.016,ink);
        d.box(a,2.918,z,1.202,.098,1.084,navy);
        for (const i of sides) {
          d.box(a+.55*i,1.581,z,.032,2.674,1.002,cold,'metal');
          d.box(a+.686*i,2.749,z,.068,.691,.112,navy,'metal',0,0,0,-.79*i);
        }
      }
    }
    // Insulated lines high on the mill's gable, carried by wall brackets.
    const gx=-3+17*s;
    for (const k of [0,1]) {
      const a=gx+s*(0.53+0.46*k);
      const y=6.84+0.59*k;
      d.pipe([[gx,3.51,17+k*0.58],[a,3.85,17+k*0.58],[a,5,17+k*0.58],[a,y-0.48,17+k*0.58],[a,y,18.4],[a,y,25.1],
        [a,y-0.47,26-k*0.58],[a,5,26-k*0.58],[a,3.85,26-k*0.58],[gx,3.51,26-k*0.58]],.097,k?navy:zinc,'metal',10,17);
      for (const z of [19,22,24.5]) d.box(gx+s*.58,y-.116,z,1.133,.048,.068,zinc,'metal');
    }
    for(const z of [15,29]) {
      d.box(gx+s*0.23,4.12,z,0.36,8.1,0.27,navy);
      d.box(gx+s*.23,1.139,z,.383,.072,.284,gold);
    }
    // Roof fan housings, a communications aerial and paired exhaust flues.
    const tx=-3+11.9*s;
    d.box(tx,8.95,22,5.6,1.63,5.2,navy);
    d.box(tx,9.85,22,5.89,0.23,5.58,0xd8e7eb);
    for(const t of sides) for(let n=0;n<4;n++)
      d.box(tx+t*2.83,8.49+n*0.32,22,0.16,0.18,4.51,zinc,'metal');
    for(const i of [0,1]) {
      const a=tx+i*1.66, h=15+i*1.76;
      d.rod([a,9.9,23],[a,h,23],.247,zinc,'metal',12);
      for(let y=10.15;y<h;y+=1.56) d.rod([a,y,23],[a,y+.049,23],.269,ink,'metal',10);
      d.rod([a,h-0.77,23],[a,h+.06,23],.254,enamel,'paint',12);
      d.rod([a,h,23],[a,h+.141,23],.272,ink,'metal',12);
    }
    d.rod([tx-1.7,9.6,21],[tx-1.7,18,21],.034,cold,'metal',6,.017);
    for(let i=0;i<4;i++) d.box(tx-1.7,15.8+i*0.48,21,2.27-i*.49,.021,.021,ink);
    // Interior bracing and roof lights on the truss edges.
    for (const v of [15.1,28.9]) {
      const a=-3+7.5*s;
      d.box(a,7.43,v,15,.049,.122,navy);
      d.box(a,6.4,v,15,.057,.135,cold,'metal');
      for (let j=0;j<12;j++) d.box(-3+s*(0.63+j*1.25),6.92,v,.059,1.578,.072,zinc,'metal',0,0,0,(j%2?1:-1)*0.89);
    }
  }
}

// The pressed end of a dry box. Ramp out of the weld into each fold
// and back under the lintel. There is only one set of doors on this box.
function blindEnd(d,x,z,a) {
  const g = new THREE.PlaneGeometry(1,1,32,3), section=[];
  const p = g.attributes.position;
  for (let i=0;i<p.count;i++) {
    const row=Math.floor(i/33), j=i%33;
    const lobe=[0,.182,.657,.842][j%4]+Math.floor(j/4);
    const rise=(row===0 || row===3 || j%4===0 || j%4===3)?0:.044;
    const depth=3.031+rise, v=(lobe-4)*.262;
    p.setXYZ(i,-depth,[2.462,2.408,.193,.148][row],v);
    if(row===1) section.push([v,depth]);
  }
  g.computeVertexNormals();
  g.rotateY(a).translate(x,0,z);
  d.add(g,0x354960,'paint');
  return section;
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
    const label=(key,u,y,v,w,yaw,profile)=>
      mark(key,x+u*c+v*s,base+y,z-u*s+v*c,w,a+yaw,profile);
    const dry=base===0;
    for(const t of sides) {
      // The shared shell already has rods, latches and a centre seam.
      // Thin rubber returns seal the two leaves against each other.
      plate(3.034,1.299,t*.019,.014,2.328,.012,ink);
      for(const ratio of [.12,.38]) {
        const v=t*2.44*ratio;
        for (const y of [.175,2.421]) plate(3.052,y,v,.055,.057,.086,ink);
        const latch=ratio<.2;
        plate(3.099,latch?1.048:1.158,t*(latch?.455:.763),.024,.026,.344,cold,'metal');
      }
      for (const y of [.27,.924,1.624,2.316]) plate(3.041,y,1.063*t,.032,.057,.193,ink,'metal');
      // The code is painted directly on the steel. Reverse the profile
      // on the second face so the letters remain legible from outside.
      const center=2.121;
      const surface=dry ? drySideProfile.map(([u,v])=>[t*(u-center),v]) : null;
      if (dry && t<0) surface.reverse();
      label('side'+index,center,2.116,(dry?.0018:1.248)*t,.822,t>0?0:Math.PI,surface);
    }
    label('end'+index,3.032,2.076,-.607,.472,half);
    label(dry?'dryMass':index===0?'coldMass':'lightMass',3.032,1.622,-.607,.318,half);
    if (dry) {
      const end=blindEnd(d,x,z,a);
      freightSnow(d,x,z,a);
      label('side'+index,-.0018,2.046,.481,.822,-half,end.map(([u,v])=>[u-.481,v]));
      // Paired fork pockets belong in the bottom side rails. Passive
      // vent hoods sit under the top rail, away from the stencil.
      for(const t of sides) {
        for(const q of sides) {
          plate(q*1.026,.109,t*1.231,.339,.094,.01,0x0c161b,'metal');
          plate(q*2.736,2.425,t*1.232,.224,.041,.008,gold);
        }
        plate(-2.472,2.268,1.204*t,.228,.117,.079,cold,'metal');
        for(const y of [2.249,2.282]) plate(-2.472,y,t*1.245,.174,.009,.009,ink);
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
    for (const t of sides) {
      plate(0,1.3,t*1.224,5.89,2.26,0.044,tint);
      for(let i=-8;i<=8;i++)
        if(i!==6 && i!==7) plate(i*.331,1.3,t*1.248,.028,2.23,.014,tint);
      for(const y of [0.18,2.42]) {
        plate(0,y,t*1.254,5.94,.071,.046,cold,'metal');
        for(const k of sides) plate(k*2.49,y,t*1.279,.262,.038,.008,gold);
      }
    }
    for(const t of sides) {
      // Access leaves flank a slatted air condenser. The lower tray
      // houses the compressor and a disconnected lead for transport.
      plate(-3.081,1.568,.736*t,.125,1.102,.522,cold);
      plate(-3.149,1.547,.736*t,.023,.057,.114,ink);
    }
    plate(-3.07,2.261,0,.115,.328,2.024,cold);
    plate(-3.058,1.558,0,.096,1.16,1.043,ink);
    for(let i=0;i<9;i++) plate(-3.119,1.093+.113*i,0,.043,.022,.916,cold);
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
    // Give both pairs of legs a footing on the quay outside the cut.
    d.level.box('concreteDirty',x,-.31,z,12,.84,8,
      {rot:angle,collide:false,map:false,nav:false,cast:false});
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

export function* dressKeel(level,hoists,plate) {
  const d=new DetailLayer(level);
  yield* glacier(d);
  yield;
  yield* winterYard(d,plate);
  yield;
  footpaths(d);
  yield;
  drums(d);
  yield;
  ribs(d);
  yield;
  suspendedHooks(level,hoists);
  yield;
  serviceDoors(d);
  yield;
  dockServices(d);
  yield;
  freight(d,plate);
  yield;
  distantCranes(d);
  d.finish();
}

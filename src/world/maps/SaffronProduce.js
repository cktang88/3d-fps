import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';
import { applyGlassSpecular } from '../Materials.js';
import { peel, produce } from './SaffronDetail.js';

const sides = [-1,1], { sin, cos, PI } = Math;
const iron = 0x4a4237, paper = 0xe6d9b6, chrome = 0xc5c6b9, timber = 0xa6744c;
const bottom = .014;

// One front surface per jar. The filling, paper and cap resolve depth
// before the glass. The bright shoulder and heel use the same reflection.
export function preserveGlass() {
  const glass = new THREE.MeshStandardMaterial({
    name:'preserveGlass', color:0x77948c, roughness:.064, envMapIntensity:1.24,
    transparent:true, opacity:.041, depthWrite:false,
  });
  markGlass(glass,null);
  glass.customProgramCacheKey=()=>'saffron-preserves';
  glass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float rim = 1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      diffuseColor.a += .37 * rim * rim;
      #include <opaque_fragment>
    `);
  };
  applyGlassSpecular(glass);
  return glass;
}

// Use the same vertices that will be drawn, even for a tilted lemon.
// Return the distance to the support plane in direction (x,y,z).
function reach(p,x,y,z) {
  const a=p.mesh.attributes.position.array;
  let r=0;
  for(let i=0;i<a.length;i+=3) r=Math.max(r,x*a[i]+y*a[i+1]+z*a[i+2]);
  return r/Math.sqrt(x*x+y*y+z*z);
}
function gap(a,b) {
  const x=a.u-b.u,y=a.h-b.h,z=a.v-b.v;
  return Math.sqrt(x*x+y*y+z*z)-reach(a,-x,-y,-z)-reach(b,x,y,z);
}

// Try the four corners of a depression. Solve the three contacts in
// each possible tripod, then check that the fourth fruit is still clear.
function settle(p,pocket,fruit,slope) {
  // About 1 mm of radial bedding compensates for the faceted rind.
  const bedding=.00123, jac=new THREE.Matrix3(), step=new THREE.Vector3();
  const u=pocket.reduce((s,q)=>s+q.u,0)/4;
  const v=pocket.reduce((s,q)=>s+q.v,0)/4;
  const side=(a,b)=> (p.u-a.u)*(b.v-a.v+(b.h-a.h)*slope)
    -(p.v-a.v+(p.h-a.h)*slope)*(b.u-a.u);
  for(let j=0;j<4;j++) {
    const triple=[pocket[j],pocket[(j+1)%4],pocket[(j+2)%4]];
    p.u=u; p.v=v; p.h=.115;
    // Move the centre by fitting three tangent planes together. Update
    // the contact directions after each small linear solve.
    for(let k=0;k<4;k++) {
      for(let i=0;i<3;i++){
        const q=triple[i],x=p.u-q.u,y=p.h-q.h,z=p.v-q.v;
        const dist=Math.sqrt(x*x+y*y+z*z);
        jac.elements[i]=x;
        jac.elements[i+3]=y;
        jac.elements[i+6]=z;
        step.setComponent(i,(-gap(p,q)-bedding)*dist);
      }
      step.applyMatrix3(jac.invert());
      p.u+=step.x; p.h+=step.y; p.v+=step.z;
    }
    if(p.h<.075 || Math.abs(p.u-u)>.022 || Math.abs(p.v-v)>.022)continue;
    // Gravity acts down the slope. Its projected line needs to pass
    // within the triangle formed by the fruit below.
    const [a,b,c]=triple;
    if(Math.min(side(a,b),side(b,c),side(c,a))<.000019)continue;
    if(triple.some(q=>Math.abs(gap(p,q)+bedding)>.0007))continue;
    if(fruit.some(q=>(p.u-q.u)**2+(p.v-q.v)**2<.1**2 && gap(p,q)<-.0016))continue;
    return true;
  }
  return false;
}

// A 58 × 41 cm grower's box. Local V points downhill towards the customer.
// The renderer reuses the meshes already fitted here. Callers inspecting
// just the arrangement receive plain, deterministic coordinates.
export function fruitStack(variety,seed,angle=0,includeMesh=false) {
  const fruit=[], lemon=variety===-1, slope=Math.tan(angle);
  const refill=cos(seed*.37)<-.675 || cos(seed*1.76)>.5;
  const make=(i,raised=false)=>{
    const phase=seed+i*2.39996;
    const leaf=raised && sin(phase*13.73+.6*cos(phase*2.13))>.781;
    const grade=lemon ? .036 : variety===0 ? .0423 : .0431;
    const r=grade*(1+(lemon ? .044 : .036)*cos(phase*3.27));
    const tall=r*(lemon ? 1.108+.043*sin(phase*4.15) : .99+.027*sin(phase*4.15));
    // Rest most lemons on a flank. A remaining sprig needs room above.
    const roll=cos(phase*2.7);
    const tilt=leaf ? .47*roll : lemon ? PI/2+.46*roll : Math.acos(.93*roll);
    const p={u:0,v:0,h:0,r,tall,tilt,turn:phase*1.267,phase,raised,leaf};
    p.mesh=peel(variety,i,p);
    return p;
  };
  // Pack six pieces across each row and work uphill from the front slat.
  const capacity=lemon && refill && angle>0 ? 5 : 4;
  for(let row=0;row<capacity;row++) {
    const line=[];
    for(let col=0;col<6;col++){
      const p=make(row*6+col);
      p.h=bottom+reach(p,0,-1,0);
      if(col) p.u=line[col-1].u+.083;
      line.push(p);
    }
    // Alternate the rows to form pockets. Adjust each row across then
    // along the slope so the lower fruit support each other.
    const last=fruit.slice(-6);
    const offset=row===0 ? .0008 : lemon ? .013 : .009;
    for(let pass=0;pass<4;pass++){
      const shift=-(line[5].u+line[0].u)/2+(row%2 ? offset : -offset);
      for(const p of line) {
        p.u+=shift;
        p.v=.1873-reach(p,0,0,1);
        for(const q of last){
          const x=p.u-q.u,y=p.h-q.h;
          if(Math.abs(x)>.093)continue;
          let z=-.069;
          for(let k=0;k<3;k++){
            const reachSum=reach(p,-x,-y,-z)+reach(q,x,y,z)-.00037;
            z=-Math.sqrt(Math.max(0,reachSum*reachSum-x*x-y*y));
          }
          p.v=Math.min(p.v,q.v+z);
        }
      }
      for(let i=1;i<6;i++)line[i].u-=gap(line[i],line[i-1])+.00036;
    }
    // Reserve 6 mm at the back for the corner battens. A recently
    // filled lemon crate may take a fifth row if the grade fits.
    if(row===4 && line.some(p=>p.v-reach(p,0,0,-1)<-.182))break;
    fruit.push(...line);
  }
  const rows=fruit.length/6;
  for(let row=0;row<rows-1;row++)for(let col=0;col<5;col++){
    const i=6*rows+row*5+col;
    if(!refill && sin(i*2.42+seed)<-.27+sin(seed)*.28)continue;
    const p=make(i,true),j=row*6+col;
    const pocket=[fruit[j],fruit[j+1],fruit[j+7],fruit[j+6]];
    if(settle(p,pocket,fruit,slope))fruit.push(p);
  }
  return includeMesh ? fruit : fruit.map(({mesh,...item})=>item);
}

// The 1 m high bench and its apron share the existing collision body.
// Positive V points to the customer. U is the customer's right, so the
// open end of the arcade is always on the left of the scale.
export function fruitStand(level,d,{print,surface},rind,x,z,face,glass) {
  const yaw = face<0?PI:0;
  const aisle = Math.abs(z)>8;
  const point = (u,h,v) => [x+face*u,1+h,z+face*v];
  const box = (u,h,v,w,t,b,color,kind='wood',angle=0) =>
    d.box(...point(u,h,v),w,t,b,color,kind,0,yaw,angle);
  const seed = x*7.32+z*.84;
  const order = x>0?[1,-1,0]:[-1,0,1];

  // Raise only the open pick tray. Low cases leave the seller a sightline
  // to the front crop, with a clear 47 cm packing strip at the back edge.
  for (let j=0;j<3;j++) {
    const u = -.51+j*.632;
    const variety = order[j];
    const closed = j!== (aisle?1:x<0?0:2);
    const stock = closed ? .011 : .129;
    if (!closed) box(u,stock/2,-.027,.596,stock,.447,0x805637);
    crate(u,.426,.006,.224+.024*sin(seed+j),variety,j,false);
    crate(u,-.022,stock,0,variety,j+3,closed);
  }
  function crate(cx,cz,base,a,variety,index,closed) {
    const t = seed+index*2.37, id = variety+1;
    const y0 = base+.204*sin(a);
    const paint = [0xb27e53,0xba925f,0xa57a55,0xc08b58][(index+id)%4];
    const local = (u,h,v) => [cx+u,y0+h*cos(a)-v*sin(a),cz+v*cos(a)+h*sin(a)];
    const slat = (u,h,v,w,b,depth,color=paint) => box(...local(u,h,v),w,b,depth,color,'wood',a);
    // Pairs of battens meet the sloping floor under the front and back
    // lips. Every crate has a bottom. The perimeter slats hold the fruit.
    for (const s of sides) {
      const v = s*.173, top = y0-v*sin(a);
      const foot = (index>=3 && !closed ? base : 0)-.0005;
      box(cx,(foot+top)/2,cz+v*cos(a),.542,top-foot,.036,0x7c5537);
      if (closed) {
        slat(0,.056,s*.196,.582,.078,.016);
        slat(0,.126,s*.196,.582,.054,.016);
      } else {
        slat(0,.049,s*.196,.582,.07,.016);
      }
      // Each of the five lid boards bears on both continuous side rails.
      const height = closed ? .139 : .084;
      slat(s*.283,.014+height/2,0,.016,height,.375);
      for (const e of sides) {
        slat(e*.265,closed ? .084 : .055,s*.176,.02,closed ? .142 : .084,.023,timber);
        d.bolt(...point(...local(e*.265,.059,s*.203)),.006,iron,0,-s*sin(a),face*s*cos(a));
      }
    }
    slat(0,.007,0,.58,bottom,.404,0x926947);
    if (closed) {
      for (let k=-2;k<=2;k++) slat(0,.158,k*.077,.579,.013,.072,paper);
      for (const s of sides) {
        const v = s*.205;
        print('box'+id,...point(...local(0,.057,v)),.218,.071,yaw+(s<0?PI:0));
      }
      return;
    }
    for (const [i,p] of fruitStack(variety,t,a,true).entries()) {
      produce(level,d,rind,...point(...local(p.u,p.h,p.v)),variety,i,{...p,yaw,pitch:a});
    }
    if (index>=3) return;
    // Spring clip on the outside of the front slat. The reverse is blank.
    const roll = .058*cos(t), u = cx+.072*sin(t*2.4);
    const [,h,v] = local(0,.078,.205);
    box(u,h-.014,v+.004,.007,.051,.012,iron,'metal');
    d.box(...point(u,h,v+.011),.127,.077,.002,paper,'wood',0,yaw,0,roll);
    print('price'+id,...point(u,h,v+.0125),.126,.076,yaw,roll);
    d.box(...point(u,h-.033,v+.014),.014,.007,.004,chrome,'metal',0,yaw,0,roll);
  }

  // A steel pan, rubber feet, spring housing and a dial on each side.
  // In the covered halls the seller works from the short end. At the
  // fountain there is a full aisle behind the long edge of the bench.
  const sx = -1.35, sz = aisle ? .053 : -.461, turn = aisle?PI/2:0;
  const scale = (u,h,v) => point(sx+u*cos(turn)+v*sin(turn),h,sz+v*cos(turn)-u*sin(turn));
  for (const i of sides) for (const j of sides) {
    d.box(...scale(i*.115,.013,j*.086),.029,.027,.029,iron,'metal');
  }
  d.box(...scale(0,.043,0),.315,.037,.242,0x567364,'paint',.012,yaw+turn);
  d.box(...scale(0,.151,0),.214,.202,.14,0x63816e,'paint',.025,yaw+turn);
  for (const f of sides) {
    d.rod(scale(0,.158,f*.062),scale(0,.158,f*.086),.103,chrome,'stainless',20,.095);
    print('dial',...scale(0,.158,f*.087),.18,.18,yaw+turn+(f<0?PI:0));
  }
  d.rod(scale(0,.247,0),scale(0,.294,0),.034,chrome,'stainless',9,.052);
  // A shallow spun pan with a returned lip. The center is closed over
  // the plunger, and the underside rolls up to meet the rim.
  const section = [[.034,.281],[.1,.286],[.169,.318],[.174,.324],
    [.17,.327],[.161,.322],[.094,.295],[.032,.294]];
  const pan = new THREE.LatheGeometry(section.map(([r,h])=>new THREE.Vector2(r,h)),32);
  d.add(pan.translate(...scale(0,0,0)),chrome,'stainless');
  // Uncoated kraft paper uses the same matte finish as the citrus leaves.
  const bags = aisle?-.46:-.069;
  for (let i=0;i<4;i++) {
    box(sx+.007*i,.004+i*.008,bags+.004*sin(i),.234,.0085,.331,
      i%2?0xc59160:0xca9f6c,'leaf');
  }
  box(sx+.021,.033,bags+.135,.229,.003,.048,0xaf784a,'leaf');

  // Preserves are within arm's reach. Each tier rests on the counter
  // or a low wooden stool. A few jars have already sold.
  box(1.32,.071,.126,.45,.143,.354,timber);
  for (let j=0;j<4;j++) for (let k=0;k<3;k++) {
    if (k===0 && sin(j+seed)<-.35) continue;
    const u=1.156+j*.107+.005*sin(j+k*7.7), v=.405-k*.184+.006*cos(j*8);
    const base=k===0 ? -.0005 : .142, lid=j%2 ? .107 : .119;
    const end = y => point(u,base+y,v);
    const phase=seed+j*5.1+k*2.84, turn=yaw+.19*sin(phase);
    // Center a flat on the label. Turn the paper, glass and cap together.
    const align=(g,y=0)=>g.rotateY(turn+PI/14).translate(...end(y));
    // Rounded heel, shoulder and the bead below the screw closure.
    const jar = turned([[.034,0],[.041,.0025],[.043,.007],[.043,lid-.026],
      [.041,lid-.019],[.0325,lid-.011],[.0345,lid-.008],[.0325,lid-.005],[.0325,lid+.0005]]);
    level.mesh(glass,align(jar),{cast:false});
    // Leave a quarter inch below the lid and follow the narrowing
    // shoulder inside the glass. Map each half onto a full cell.
    const top=lid-.00635;
    const gel=turned([[.037,.004],[.0396,.008],[.0396,lid-.026],[.029,lid-.012],
      [.028,top],[0,top-.001]]);
    const {position,uv}=gel.attributes;
    for (let i=0;i<uv.count;i++) uv.setXY(i,Math.abs(2*uv.getX(i)-1),(position.getY(i)-.004)/(top-.004));
    surface('pulp'+(j%2),gel.rotateY(phase).translate(...end(0)));
    // The ink is on the paper. Use the front three flats of the
    // 0.3 mm wrap for the print and the unmarked margins for the back.
    const band = new THREE.CylinderGeometry(.0433,.0433,.041,14,1,true,-PI);
    const sheet = band.attributes.uv;
    for (let i=0;i<sheet.count;i++) {
      const x=sheet.getX(i);
      const front=THREE.MathUtils.clamp((x*14-5)/3,0,1);
      sheet.setX(i,.05+.14*x+.77*front);
    }
    surface('jam'+(j%2),align(band,.052));
    // Rolled bottom seam and the shallow stamped recess on the top.
    const cap=turned([[.0315,lid],[.036,lid+.0015],[.035,lid+.0035],
      [.035,lid+.0085],[.033,lid+.01],[.029,lid+.01],[.027,lid+.0085],[0,lid+.0085]]);
    d.add(align(cap),j%2?0xb75c39:0xd9ad63,'stainless');
  }
}

function turned(profile) {
  const g=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),14);
  // At a closed end both corners of the final quad touch the axis.
  // Keep just its first triangle and normalize the short end normals.
  if (profile.at(-1)[0]===0) {
    const count=6*(profile.length-1);
    g.setIndex(new THREE.BufferAttribute(g.index.array.filter((_,i)=>i%count<count-3),1));
  }
  g.normalizeNormals();
  return g;
}

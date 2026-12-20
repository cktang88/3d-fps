import * as THREE from 'three';

const terrace=2.8, lip=.018;
const tones=[0xb7ab98,0xaca293,0xb6aa99,0xbbae9a,0xb8aa92,0xa79e8b,0xc2b59e,0xb1a492];

// Individual dressed slabs on a limestone core. The stone rises 3 mm
// towards the next riser to shed water. A few chips interrupt the rounded
// lip. Change the cut of the scan at each 5 mm lime mortar joint.
function course(d, at, width, depth, rise, seed) {
  const p=[], col=[], index=[], uv=[];
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const count=Math.round(width/.62+random()-.5), step=width/count;
  const buff=new THREE.Color(), mortar=0x877864;
  let right=-width/2;
  for (let i=0;i<count;i++) {
    const left=right;
    right=i===count-1 ? width/2 : (i+1)*step-width/2+(random()-.5)*.24;
    const a=left+.0024,b=right-.0024, tone=tones[Math.floor(random()*tones.length)];
    const u=random(), v=random(), wear=random()*.004, nose=.022+random()*.002, thick=.052+random()*.007;
    const sections=[[a,0],[b,0]];
    if (rise && random()<(Math.abs(a+b)<width*.7 ? .26 : .13)) {
      const center=a+(.18+.64*random())*(b-a);
      sections.splice(1,0,[center-.015-random()*.025,0],[center,.012+random()*.012],[center+.012+random()*.02,0]);
    }
    function vert(x,y,z,k,c=tone) {
      p.push(...at(x,y,z));
      buff.set(c).multiplyScalar(k);
      col.push(buff.r,buff.g,buff.b);
      uv.push(u+x/1.55,v+(z+y)/1.55);
    }
    function joint(l,r) {
      const start=p.length/3;
      for (const x of [l,r]) {
        if (rise) {
          vert(x,-rise+.001,-.001,.77,mortar);
          vert(x,-.002,-.007,.69,mortar);
        }
        vert(x,.0015,.002,.83,mortar);
        vert(x,.002,depth-.001,.8,mortar);
      }
      const stride=rise?4:2;
      for (let j=start;j<start+stride-1;j++) index.push(j,j+1,j+stride,j+stride,j+1,j+stride+1);
    }
    joint(i?a-.0049:left,a+.0001);
    if (i===count-1) joint(b-.0001,right);
    function profile(chip) {
      return rise ? [
        [-rise+.003,-.002,.84,0xb9a78d],[-thick,-.002,.53,0xb9a78d],
        [-thick,-nose+.003,.58],[-.008-wear-chip,-nose+chip*.35,.93],
        [.003,-.013+wear+chip,1.06-chip*7],[.006,depth-.001,.93]
      ] : [[.003,0,.99],[.006,depth-.001,.96]];
    }
    for (let j=1;j<sections.length;j++) {
      const [x0,w0]=sections[j-1], [x1,w1]=sections[j];
      const A=profile(w0), B=profile(w1);
      for (let k=1;k<A.length;k++) {
        const q=p.length/3;
        vert(x0,...A[k-1]); vert(x0,...A[k]);
        vert(x1,...B[k-1]); vert(x1,...B[k]);
        index.push(q,q+1,q+2,q+2,q+1,q+3);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.userData.detailUV=true;
  g.setIndex(index);
  d.add(g,0xffffff,'stone');
}

function flight(d, x, z, yaw, width, run, y, rise, steps, name) {
  d.level.stairs('limestone',x,z,yaw,width,rise,run,y,{name,steps,convex:true});
  // Use the centre of the worn edge for the bot's sole contact.
  d.level.footSurfaces.at(-1).lip=lip;
  const r=rise/steps, g=run/steps, dx=Math.round(Math.sin(yaw)), dz=Math.round(Math.cos(yaw));
  const at=(w,t,a)=>[x+dz*w+dx*a,y+t,z-dx*w+dz*a];
  for (let i=0;i<steps;i++) {
    course(d,(w,t,a)=>at(w,t+r*(i+1),a+g*i),width,g,r,Math.round(x*119+z*214)+i*735);
  }
}

// A single iron grip fixed to the wall on the clear side of each entry.
// Turn the ends into the masonry to keep the walking line free of hooks.
function handrail(d,wall,bends) {
  const finish=0x514a40, radius=.0185;
  const point=(u,y,b=.069)=>wall(u,y+.918,b);
  for (let j=0;j<bends.length-1;j++) {
    const [a,y0]=bends[j], [b,y1]=bends[j+1], length=b-a;
    const at=u=>point(u,y0+(y1-y0)*(u-a)/length);
    const begin=at(j?a-.006:a+.04);
    const end=at(j===bends.length-2?b-.04:b+.006);
    d.rod(begin,end,radius,finish,'metal',12);
    if (!j || j===bends.length-2) continue;
    const n=Math.ceil(length/1.22);
    for (let i=0;i<n;i++) {
      const t=(i+.5)/n, u=a+length*t, y=y0+(y1-y0)*t;
      const foot=(h,z)=>point(u,y+h,z);
      d.rod(foot(-.115,-.003),foot(-.115,.008),.038,0x645343,'metal',10);
      d.pipe([foot(-.115,.005),foot(-.114,.042),foot(-.105,.061),foot(-.086,.069),foot(-.011,.069)],
        .009,finish,'metal',7,7);
    }
  }
  for (const side of [-1,1]) {
    const [u,y]=bends.at(side<0?0:-1), p=(a,k)=>point(u-a*side,y,k);
    d.pipe([p(.048,.069),p(.021,.062),p(.005,.044),p(0,.022),p(0,-.008)],radius,finish,'metal',12,7);
    d.rod(p(0,-.003),p(0,.007),.033,0x645343,'metal',12);
  }
}

// The 135 mm between the bell stair and each house carries a sloping
// channel. Its low centre meets the street gully level with the grate.
function gutter(d,s) {
  const section=[[1.961,.028],[1.944,.028],[1.93,.002],[1.852,.002],[1.84,.023],[1.824,.023]];
  if (s<0) section.reverse();
  const w=section.length-1, g=new THREE.PlaneGeometry(1,1,w,2), col=[];
  for (let j=0;j<3;j++) for (const [k,[x,y]] of section.entries()) {
    const value=j===0?.45:y===.002?.63:1;
    col.push(value,value,value);
    g.attributes.position.setXYZ((w+1)*j+k,s*x,j===0?-.004:j===1?.011+y:2.793+y,j===2?-19.5:-13.86);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.computeVertexNormals();
  d.add(g,0xad9b85,'stone');
  // The first two steps on the arcade side need an exposed cheek.
  if (s>0) {
    const side=new THREE.PlaneGeometry(1,1);
    for (let i=0;i<4;i++) side.attributes.position.setXYZ(i,1.961,i<2?.039+.315*(i%2):-.004,-13.86-.635*(i%2));
    side.computeVertexNormals();
    d.add(side,0xa48e74,'stone');
  }
  const x=1.864*s,z=-13.73;
  d.box(x,.0019,z,.168,.0038,.241,0x302d28,'stone');
  for (const a of [-1,1]) {
    d.box(x+a*.085,.008,z,.014,.01,.258,0x665749,'metal');
    d.box(x,.008,z+a*.122,.156,.01,.014,0x665749,'metal');
  }
  for (let i=-4;i<=4;i++) d.box(x,.008,z+.023*i,.156,.009,.011,0x524e46,'metal');
}

export function cisternFlight(d,s) {
  // Step back from the bath house and keeper's flat. Twelve risers
  // reach the rest, another five take the same stride to the cistern.
  const start=.86, going=.30, run=12*going, rise=terrace*12/17, yaw=-s*Math.PI/2;
  const next=7-5*going, rest=next-start-run;
  flight(d,s*(17-start),-22,yaw,5,run,0,rise,12,'Cistern');
  d.level.box('limestone',s*(17-next+rest/2),rise/2,-22,rest,rise,5,{map:false});
  d.level.box('limestone',s*(10+(7-next)/2),rise/2,-22,7-next,rise,5,{map:false});
  for (let i=0;i<3;i++) {
    const a=start+run+i*rest/3;
    course(d,(w,t,v)=>[s*(17-a-v),rise+t,-22+w*s],5,rest/3,0,s*123+i*611);
  }
  flight(d,s*(17-next),-22,yaw,5,7-next,rise,terrace-rise,5,'Cistern');
  const wall=(u,y,dz)=>[s*(17-u),y,-22+s*(2.5-dz)], lead=going+lip;
  handrail(d,wall,[[.413,0],[start-lead,0],[start+run-lead,rise],
    [next-lead,rise],[7-lead,terrace],[6.92,terrace]]);
}

export function bellFlight(d) {
  flight(d,0,-13.86,Math.PI,3.65,5.64,0,terrace,18,'Bell stair');
  for (const s of [-1,1]) gutter(d,s);
  const wall=(u,y,dx)=>[-1.96+dx,y,-13.86-u], lead=5.64/18+lip;
  handrail(d,wall,[[-.55,0],[-lead,0],[5.64-lead,terrace],[5.56,terrace]]);
}

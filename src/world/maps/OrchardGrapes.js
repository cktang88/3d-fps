import * as THREE from 'three';
import { berry, fruitGeometry } from './OrchardFruit.js';

// Positions are local to the end of the peduncle, Y upward. Small wine
// grapes weigh about 1.5–2 g. At 1.06 g/cm³ the median radius is 7.2 mm.
export function wineBunch(phase,white) {
  let seed=1+Math.floor(Math.abs(phase)*61307);
  const jitter=()=>(seed=seed*16807%2147483647)/2147483647-.5;
  const variety=white?3:Number(Math.cos(phase*2.7)>0);
  const fruit=[];
  function row(n,root,angle) {
    const radial=n>1 ? .0073/Math.sin(Math.PI/n) : 0;
    for(let i=0;i<n;i++){
      const a=angle+i*2*Math.PI/n+.19*jitter(), reach=radial+.004*jitter();
      const x=root[0]+reach*Math.cos(a), z=root[2]+reach*Math.sin(a);
      const y=root[1]-.01+.008*jitter()+.004*Math.sin(a+phase);
      const r=.0072+.0017*jitter(), tone=variety<2&&jitter()>.435 ? 2:variety;
      fruit.push({x,y,z,r,tile:tone*4+Math.floor(2+4*jitter()),root});
    }
  }
  // Each whorl grows from the central or side stem. Fill the wide top
  // and taper into a narrow tail. One side branch carries a small lobe.
  const rows=white?[7,10,11,11,10,9,8,6,4,2]:[5,8,10,10,10,9,8,7,6,5,3,1];
  const step=.0129+.0016*jitter(), spine=[];
  for(let i=0;i<rows.length;i++) {
    const n=rows[i]+(i>0&&i<7?Math.round(2*jitter()):0);
    const origin=[.004*Math.sin(.49*i+phase),-step*i,.003*Math.cos(.66*i+phase)];
    const a=phase+2.39*i+jitter();
    spine.push(origin);
    row(n,origin,a);
    if(n>=6)row(n>10 ? 3 : n>=9 ? 2 : 1,origin,a+.74);
  }
  const angle=phase*.37, wing=[];
  for(let i=0;i<(white?2:3);i++){
    const reach=.038+.003*i+.005*jitter();
    const origin=[reach*Math.cos(angle),-.004-step*i,reach*Math.sin(angle)];
    wing.push(origin);
    row(4-i,origin,angle+i*2.39);
  }

  // Resolve skin contacts once, when the map is built. A local seed
  // keeps leaf placement independent of iteration and berry count.
  for(let k=0;k<7;k++)for(let i=0;i<fruit.length;i++) {
    const a=fruit[i];
    for(let j=i+1;j<fruit.length;j++) {
      const b=fruit[j], y=a.y-b.y;
      if(Math.abs(y)>a.r+b.r)continue;
      const x=a.x-b.x, z=a.z-b.z, d2=x*x+y*y+z*z, min=a.r+b.r;
      if(!d2 || d2>=min*min)continue;
      const push=.51*(min/Math.sqrt(d2)-1);
      a.x+=push*x; a.y+=push*y; a.z+=push*z;
      b.x-=push*x; b.y-=push*y; b.z-=push*z;
    }
  }
  let mass=0,sx=0,sz=0;
  for(const v of fruit){
    const m=1.06*4/3*Math.PI*(100*v.r)**3;
    sx+=v.x*m; sz+=v.z*m; mass+=m;
  }
  // Centre the hanging load under the peduncle.
  for(const v of fruit){v.x-=sx/mass; v.z-=sz/mass;}
  for(const p of [...spine,...wing]){p[0]-=sx/mass;p[2]-=sz/mass;}
  return {fruit,spine,wing,mass};
}

// One small stem attaches each berry to its parent whorl. The two base
// points per whorl are shared. All the fruit still uses one skin batch.
function drawBunch(level,d,material,{fruit,spine,wing},at) {
  const pos=[], offsets=[], uv=[], indices=[], stems=[], stalks=[];
  const top=at(0,.014,0);
  d.pipe([top,...spine.map(p=>at(...p))],.0021,0x91743a,'leaf',3,spine.length);
  // The shoulder turns sharply after a long first internode. Put a
  // joint at each whorl so the lateral stalks actually meet the stem.
  let start=top;
  for(const node of wing) {
    const end=at(...node);
    d.rod(start,end,.0016,0x91743a,'leaf',3);
    start=end;
  }
  let base,prev;
  for(const {x,y,z,r,tile,root} of fruit) {
    if(root!==prev) {
      base=stems.length/3;
      stems.push(...at(...root),...at(root[0],root[1]+.0022,root[2]));
      prev=root;
    }
    const centre=at(x,y,z);
    berry(pos,offsets,uv,indices,...centre,r,tile);
    stalks.push(base,base+1,stems.length/3);
    stems.push(...centre);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(stems,3));
  g.setIndex(stalks);
  d.add(g,0x978043,'leaf');
  level.mesh(material,fruitGeometry(pos,offsets,uv,indices),{cast:false});
}

export function hangingBunch(level,d,material,bunch,[x,y,z]) {
  drawBunch(level,d,material,bunch,(u,h,v)=>[x+u,y+h-.014,z+v]);
}

// The lower tangent planes of the two picked samples each rest on three
// skins with the centre of mass between them. Face the cut ends outwards.
export function pickedBunch(level,d,material,x,y,z,side) {
  const bunch=wineBunch(17+side*11,side>0);
  const up=side>0 ? new THREE.Vector3(.98455,.12759,.11993) : new THREE.Vector3(.98583,.13953,.09312);
  const rot=new THREE.Quaternion().setFromUnitVectors(up.normalize(),new THREE.Vector3(0,1,0));
  const lift=Math.max(...bunch.fruit.map(p=>p.r-up.dot(p)));
  const at=(u,h,v)=>{
    const p=new THREE.Vector3(u,h,v).applyQuaternion(rot);
    return [x+side*(p.x-.065),y+p.y+lift,z+side*(p.z+.038)];
  };
  drawBunch(level,d,material,bunch,at);
  d.pipe([at(0,.014,0),at(.003,.043,.009),at(.012,.062,.006)],.0029,0x77522b,'wood',5,4);
}

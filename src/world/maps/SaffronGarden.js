import * as THREE from 'three';

const { sin, cos, PI } = Math;

// Base to tip, in pixels on Poly Haven's Flower Gazania sheet. Each
// section follows the midrib and extends past both edges of the leaf.
const leaves = [
  [[48,588,31],[210,503,85],[338,435,93],[455,405,79],[568,397,51]],
  [[752,672,27],[645,638,83],[519,611,83],[395,624,85],[282,664,41]],
  [[948,595,39],[898,591,53],[824,584,57],[753,559,57],[690,525,43]],
  [[734,779,45],[779,763,57],[845,744,51],[906,728,46],[971,714,46]],
];
const heads = [[190,843,178],[519,873,140]];

// If decoding fails keep the cutouts, stem positions and visibility
// batches. Paint a small substitute in the same UV islands.
function fallbackGazania() {
  const n=128, pixels=new Uint8Array(n*n*4);
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const x=(i+.5)*8, y=(j+.5)*8, offset=(i+(n-1-j)*n)*4;
    for (const leaf of leaves) for (let k=1;k<leaf.length;k++) {
      const [u,v,w]=leaf[k-1], [a,b,c]=leaf[k];
      const t=(x-u)/(a-u);
      if (t<(k===1 ? -.11 : 0) || t>1) continue;
      const s=(k-1+t)/4;
      if (Math.abs(y-v-t*(b-v)) < (w+t*(c-w))*(.34-.18*s+.45*sin(PI*s)))
        pixels.set([93,112,62,255],offset);
    }
    for (const [u,v,r] of heads) {
      const d=Math.hypot(x-u,y-v)/r;
      if (d<.83+.105*sin(14*Math.atan2(y-v,x-u)))
        pixels.set(d<.36?[93,49,15,255]:[245,151,21,255],offset);
    }
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.colorSpace=THREE.SRGBColorSpace;
  map.needsUpdate=true;
  return map;
}

export function gardenMaterials(level) {
  // P05–95 of the scanned roughness is 236–239 / 255.
  const bark=new THREE.MeshStandardMaterial({
    name:'palmBark', map:level.saffronBark ?? null,
    color:level.saffronBark ? 0xffffff : 0x594d45, roughness:.93,
    normalMap:level.saffronBarkNormal ?? null, normalScale:new THREE.Vector2(.92,.92),
  });
  const gazania=new THREE.MeshStandardMaterial({
    name:'gazania',map:level.saffronGazania ?? fallbackGazania(),
    alphaTest:.42,side:THREE.DoubleSide,roughness:.83,
  });
  level.mats.applyUnify(bark,{grime:.13,wet:.42,sat:1,contact:.72,streaks:.15});
  level.mats.applyUnify(gazania,{grime:0,wet:.2,sat:1,contact:.7,streaks:0});
  return {bark,gazania};
}

function surface(points,uv,indices) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// A weathered, trimmed shaft. The collar swells at both the soil
// and the crown. The older growth in the middle lies nearly flush.
export function palmTrunk(level,bark,x,z,h) {
  const points=[], uv=[], indices=[];
  const n=16, rows=Math.ceil((h-.8)/.132), phase=1.63*x+.77*z;
  for (let j=0;j<=rows;j++) {
    const t=j/rows, y=.8+(h-.8)*t, bend=sin(PI*t);
    const crown=Math.exp(10*(t-1)), foot=Math.exp(-9*t);
    const radius=.155-.018*t+.034*foot+.037*crown;
    for (let i=0;i<=n;i++) {
      const a=2*PI*(i%n)/n+phase, k=points.length/3;
      const r=radius+.005*sin(3*a+.81*j)+(.004+.012*crown)*cos(6*a+1.69*j);
      const lift=.025*bend*sin(2*a+.41*j);
      points.push(x+sin(a)*r+.017*bend*sin(phase), y+lift, z+cos(a)*r+.017*bend*cos(phase));
      uv.push(i/n,.37*cos(phase)+(y-.8)/1.34);
      if (j<rows && i<n) indices.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
    }
  }
  const center=points.length/3;
  points.push(x,h+.085,z);
  uv.push(.5,.5);
  for (let i=0;i<n;i++) {
    const k=(rows*(n+1)+i)*3, a=i*2*PI/n+phase;
    points.push(points[k],points[k+1],points[k+2]);
    uv.push(.5+.13*sin(a),.5+.13*cos(a));
    indices.push(center,center+1+i,center+1+(i+1)%n);
  }
  // Fibrous crown. Turn the scan so the grain follows the descending
  // strands. Bury both ends against the trunk and the raised soil.
  const fibres=64, collar=points.length/3;
  for (let i=0;i<=fibres;i++) {
    const u=i%fibres, a=u*2*PI/fibres+phase;
    const tuft=.5+.5*sin(7*a+phase);
    const fold=.006*cos(u*2.49+phase)+.003*sin(u*14.9);
    const dy=.009*sin(4*a)+.007*cos(19*a);
    const profile=[[.204,.801],[.192+.01*tuft+fold,.83+dy*.51],
      [.179+.009*tuft+fold,.85+.021*tuft+dy],[.151,.875+.025*tuft+dy]];
    for (let j=0;j<profile.length;j++) {
      const [r,y]=profile[j], b=a+.018*sin(a*14+j*1.1);
      const k=points.length/3;
      points.push(x+r*sin(b),y,z+r*cos(b));
      uv.push(.42+(y-.8)/.76,.11-2*i/fibres);
      if(i<fibres && j+1<profile.length)indices.push(k,k+4,k+1,k+1,k+4,k+5);
    }
  }
  const g=surface(points,uv,indices), normal=g.attributes.normal;
  // The two sides of a repeating scan share the same shading normal.
  const a=new THREE.Vector3(), b=new THREE.Vector3();
  function join(i,j) {
    a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,j)).normalize();
    for (const k of [i,j]) normal.setXYZ(k,a.x,a.y,a.z);
  }
  for (let i=0;i<=rows*(n+1);i+=n+1) join(i,i+n);
  for (let j=0;j<4;j++) join(collar+j,collar+4*fibres+j);
  level.mesh(bark,g);
}

// The older roots at the foot of a date palm descend in small clumps.
// Raise a little of the soil between them. Use the same world projection
// as the bed so the aggregate continues across the edge of the mound.
export function rootCrown(level,x,z,soil) {
  const phase=x*2.13+z*.62, n=26;
  const points=[], uv=[], indices=[];
  for (let i=0;i<n;i++) {
    const a=i*2*PI/n, b=phase+i*4.11;
    const edge=.252+.017*cos(b)+.013*sin(3*a+phase);
    const rise=.019+.008*cos(b*1.3)+.006*sin(5*a+phase);
    for (const [r,y] of [[.149,rise+.007],[.194+.009*sin(b),rise],[edge,-.004]]) {
      const u=x+r*sin(a), v=z+r*cos(a);
      points.push(u,soil+y,v);
      uv.push(u/.94,v/.94);
    }
    const k=3*i, next=3*((i+1)%n);
    for (const j of [0,1]) indices.push(k+j,k+j+1,next+j,next+j,k+j+1,next+j+1);
  }
  level.mesh('ground',surface(points,uv,indices),{cast:false});
}

// Each flower has a raised disk, cupped petals and its own tilt. The
// central vertex meets the tip of the stem even on the steepest heads.
function daisy(points,uv,indices,tip,phase) {
  const [cx,cy,size]=heads[cos(phase*7)>0 ? 0 : 1];
  const center=points.length/3, radius=.047+.004*sin(phase*7.2);
  const tilt=.38+.26*sin(phase), n=12;
  points.push(...tip);
  uv.push(cx/1024,1-cy/1024);
  for (const ring of [.26,1]) for (let i=0;i<n;i++) {
    const a=2*PI*i/n, p=ring*cos(a), q=ring*sin(a);
    const y=ring<1 ? -.004 : .009+.005*sin(5*a+phase);
    const u=radius*p, w=y*sin(tilt)-radius*q*cos(tilt);
    points.push(tip[0]+u*cos(phase)+w*sin(phase),tip[1]+y*cos(tilt)+radius*q*sin(tilt),
      tip[2]+w*cos(phase)-u*sin(phase));
    uv.push((cx+size*p)/1024,1-(cy+size*q)/1024);
    const b=center+1+i, c=center+1+(i+1)%n;
    if (ring<1) indices.push(center,b,c);
    else indices.push(b,b+n,c,c,b+n,c+n);
  }
}

// The broad lower leaves arch back to the rim. Narrower leaves in
// the heart stand upright. Bend each side away from the central vein.
export function flowers(d,gazania,x,z,side,soil) {
  const phase=x*7.2+z*3.7, y=soil-.003, height=.212+.04*cos(phase*3);
  const points=[], uv=[], indices=[];
  for (let i=0;i<12;i++) {
    const a=phase+i*2.4, r=.214-.01*i+.024*cos(a*3), h=height*(.38+.046*i+.088*sin(a));
    const blade=leaves[(i<6?0:2)+(sin(a)>0?1:0)];
    const width=(i<6?.037:.023)*(1+.16*sin(a*5)), twist=.034*cos(a*7);
    for (let row=0;row<blade.length;row++) {
      const t=row/4, [cx,cy,w]=blade[row];
      const rise=h*(1.21*sin(t*1.97)-(.24-.16*sin(a))*t*t);
      for (const s of [-1,0,1]) {
        const q=s*width*w/(i<6?84:55), u=q+twist*t*t;
        const k=points.length/3;
        points.push(x+u*cos(a)+r*t*sin(a),y+rise-Math.abs(q)*.24+q*t*.3*sin(a),
          z-u*sin(a)+r*t*cos(a));
        uv.push(cx/1024,1-(cy+s*w)/1024);
        if (s<1 && row<4) indices.push(k,k+3,k+1,k+1,k+3,k+4);
      }
    }
  }
  for (const s of [-1,1]) {
    if (s===-1 && cos(phase)<-.34) continue;
    const tip=[x+.103*s,y+height+.013*s,z+side*.084];
    d.rod([x+s*.028,y,z],tip,.0022,0x556d32,'leaf',4);
    daisy(points,uv,indices,tip,phase+s*1.92);
  }
  d.level.mesh(gazania,surface(points,uv,indices),{cast:false});
}

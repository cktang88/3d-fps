import * as THREE from 'three';

export function oliveBark(l) {
  const bark = new THREE.MeshStandardMaterial({
    color: l.barkColor ? 0xd9d2c4 : 0x655444,
    map: l.barkColor ?? null, normalMap: l.barkNormal ?? null,
    normalScale: new THREE.Vector2(1.32,1.32), roughnessMap: l.barkRoughness ?? null,
    roughness: .98,
  });
  bark.name='oliveBark';
  return bark;
}

// Follow the centreline of each shoot from inside its parent right into
// the leaf spray. There is no cut cross-section at any of the visible forks.
export function oliveTree(level,bark,x,z,tips) {
  const point=(u,y,w)=>new THREE.Vector3(x+u,y,z+w);
  function grow(path,base,sides,steps,seed,trunk=false) {
    const curve=new THREE.CatmullRomCurve3(path);
    const tube=new THREE.TubeGeometry(curve,steps,1,sides,false);
    const {position,normal,uv}=tube.attributes;
    const centre=new THREE.Vector3(), n=new THREE.Vector3();
    const len=curve.getLength();
    for(let i=0;i<=steps;i++) {
      const t=i/steps, row=i*(sides+1);
      curve.getPointAt(t,centre);
      const flare=trunk ? .53*Math.exp(-17*t)+.19*Math.exp(-160*(t-.31)**2) : 0;
      const twist=1.22*Math.sin(t*6+seed)+3.2*t;
      for(let j=0;j<=sides;j++){
        const k=row+j, a=j*2*Math.PI/sides;
        const ridges=.13*Math.sin(3*a+twist)+.09*Math.cos(7*a-4*t+seed)
          +.065*Math.sin(5*a+7*t+seed)+.055*Math.cos(11*a+2*twist);
        const r=base*(.012+(1-t)**.82)*(1+flare+ridges);
        n.fromBufferAttribute(normal,k).multiplyScalar(r).add(centre);
        position.setXYZ(k,n.x,n.y,n.z);
        // One full wrap at the seam, with a small helical drift to carry
        // long furrows up the trunk. Use arc length to avoid pinched grain.
        uv.setXY(k,j/sides+seed+.025*twist,t*len/(.49+base*4.7)+seed*.41);
      }
    }
    tube.computeVertexNormals();
    for(let i=0;i<=steps;i++){
      const a=i*(sides+1), b=a+sides;
      n.set(normal.getX(a)+normal.getX(b),normal.getY(a)+normal.getY(b),normal.getZ(a)+normal.getZ(b)).normalize();
      for(const k of [a,b])normal.setXYZ(k,n.x,n.y,n.z);
    }
    level.mesh(bark,tube);
    return curve;
  }
  const limbs=[];
  const trunk=grow([point(0,.67,0),point(.105,1.12,-.06),point(.015,1.53,.065),
    point(.104,1.95,.021),point(.02,2.37,.44),point(-.13,2.74,.69),
    point(.025,3.23,.58),tips[0]],.298,24,33,x,true);
  limbs[0]=trunk;
  for(const j of [1,7]){
    const a=j*2.4+.22*Math.sin(z+j), u=Math.sin(a),w=Math.cos(a);
    const elbow=2.62+.19*Math.sin(x+j);
    limbs[j]=grow([trunk.getPointAt(j===1?.265:.345),
      point(.095+.34*u-.078*w,elbow-.33,.34*w+.078*u),
      point(.095+.615*u,elbow,.615*w),point(.07+.68*u,elbow+.29,.68*w),
      point(.04+.59*u,elbow+.59,.59*w),tips[j]],.17,16,27,z+j);
  }
  for(let j=0;j<tips.length;j++) {
    const tip=tips[j];
    if(!limbs[j]) {
      const parent=[0,1,7][Math.round(j*2.4*3/(2*Math.PI))%3];
      const a=limbs[parent].getPointAt((parent===0?.57:.39)+.075*Math.sin(x+j));
      const b=a.clone().lerp(tip,.39);
      b.x+=.15*Math.sin(j); b.z+=.13*Math.cos(j);
      limbs[j]=grow([a,b,b.clone().lerp(tip,.55).add(new THREE.Vector3(.095,0,-.087)),tip],.081,8,7,x+j);
    }
    for(const s of [-1,1]) {
      const a=limbs[j].getPointAt(.67+.07*s);
      const end=tip.clone().add(new THREE.Vector3(.68*s*Math.sin(j*2.44),-.17,.68*s*Math.cos(j*2.44)));
      const joint=a.clone().lerp(end,.58); joint.y-=.115;
      grow([a,joint,end],.027,5,3,j+s);
    }
  }
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3+x,u=Math.cos(a),w=Math.sin(a);
    grow([trunk.getPointAt(.114),point(.29*u,1,.29*w),point(.46*u,.873,.46*w),point(.77*u,.755,.77*w)],.13,7,4,i+x);
  }
}
